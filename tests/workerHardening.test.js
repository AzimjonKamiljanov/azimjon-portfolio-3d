import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../worker.js";
import { readCappedText } from "../worker/http.js";

const ENV = {
  TELEGRAM_BOT_TOKEN: "mock_token",
  TELEGRAM_CHAT_ID: "1",
  ENVIRONMENT: "production",
};
const TURNSTILE = { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "sec" };
const LEAD = { name: "Visitor", contact: "@visitor", message: "Salom!" };

let ipCounter = 0;
/** A fresh address per request, so the in-memory limiter stays out of the way. */
const freshIp = () => `203.0.113.${++ipCounter}`;

function contact(body, env = ENV, headers = {}) {
  return worker.fetch(
    new Request("https://azimjon.dev/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": freshIp(),
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    env,
  );
}

/** Stubs fetch: siteverify answers `verdict`, Telegram answers ok. */
function stubFetch(verdict) {
  const spy = vi.fn(async (url) =>
    String(url).includes("siteverify")
      ? Response.json(verdict)
      : Response.json({ ok: true }),
  );
  vi.stubGlobal("fetch", spy);
  return spy;
}

const reachedTelegram = (spy) =>
  spy.mock.calls.some(([url]) => String(url).includes("api.telegram.org"));

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("contact: malformed input", () => {
  it.each([[42], [true], [{ a: 1 }], [["uz"]], [null]])(
    "does not crash on a non-string lang (%j)",
    async (lang) => {
      stubFetch();
      const res = await contact({ ...LEAD, lang });
      expect(res.status).toBe(200);
      expect((await res.json()).ok).toBe(true);
    },
  );

  it("still honours a valid language in any case", async () => {
    const res = await contact({ name: "", lang: "EN" });
    expect(await res.json()).toMatchObject({
      error: "Please fill in all fields correctly.",
      code: "validationError",
    });
  });

  it("counts bytes, not UTF-16 units, against the 10 KB cap", async () => {
    // 4,000 CJK characters: 4,000 UTF-16 units but 12,000 bytes.
    const body = JSON.stringify({ ...LEAD, pad: "漢".repeat(4000) });
    const req = new Request("https://azimjon.dev/", { method: "POST", body });
    expect(body.length).toBeLessThan(10240);
    expect(await readCappedText(req, 10240)).toBeNull();
    expect((await contact(body)).status).toBe(413);
  });

  it("stops reading an undeclared stream once it passes the cap", async () => {
    let pulled = 0;
    const body = new ReadableStream({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1024));
      },
    });
    const req = new Request("https://azimjon.dev/", {
      method: "POST",
      body,
      duplex: "half",
    });
    expect(await readCappedText(req, 4096)).toBeNull();
    expect(pulled).toBeLessThan(10);
  });
});

describe("contact: what a Turnstile token was issued for", () => {
  const env = { ...ENV, ...TURNSTILE };
  const body = { ...LEAD, "cf-turnstile-response": "token" };

  it.each([
    [
      "the real form",
      { hostname: "azimjon.dev", action: "moon-terminal-contact" },
      200,
    ],
    ["no action", { hostname: "azimjon.dev" }, 200],
    [
      "another site",
      { hostname: "evil.example", action: "moon-terminal-contact" },
      400,
    ],
    ["the AI chat widget", { hostname: "azimjon.dev", action: "twin" }, 400],
  ])("token from %s", async (_name, verdict, status) => {
    const spy = stubFetch({ success: true, ...verdict });
    const res = await contact(body, env);
    expect(res.status).toBe(status);
    expect(reachedTelegram(spy)).toBe(status === 200);
  });

  it("rejects a token that is not a string without calling Cloudflare", async () => {
    const spy = stubFetch({ success: true });
    const res = await contact({ ...LEAD, turnstileToken: { a: 1 } }, env);
    expect(res.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("POST /api/csp-report", () => {
  const report = (body, method = "POST") =>
    worker.fetch(
      new Request("https://azimjon.dev/api/csp-report", {
        method,
        headers: {
          "Content-Type": "application/csp-report",
          "CF-Connecting-IP": freshIp(),
        },
        ...(method === "POST" ? { body } : {}),
      }),
      ENV,
    );

  it("is named by the policy the Worker sends", async () => {
    const res = await worker.fetch(
      new Request("https://azimjon.dev/api/config"),
      ENV,
    );
    expect(res.headers.get("Content-Security-Policy")).toContain(
      "report-uri /api/csp-report",
    );
  });

  it("logs one sanitised line and no query string", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await report(
      JSON.stringify({
        "csp-report": {
          "effective-directive": "script-src-attr\nforged line",
          "blocked-uri": "https://x.example/a?token=secret",
        },
      }),
    );
    expect(res.status).toBe(204);
    expect(warn).toHaveBeenCalledOnce();
    const line = warn.mock.calls[0].join(" ");
    expect(line).toContain("script-src-attr");
    expect(line).not.toMatch(/\n|secret/);
  });

  it("ignores junk, oversize bodies and other methods", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await report("not json")).status).toBe(204);
    expect((await report("x".repeat(9000))).status).toBe(204);
    expect((await report(null, "GET")).status).toBe(405);
    expect(warn).not.toHaveBeenCalled();
  });
});
