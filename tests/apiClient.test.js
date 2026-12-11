import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../worker.js";
import {
  ApiError,
  TWIN_ACTION,
  askTwin,
  createTwinSession,
  getConfig,
  getPresence,
  sendContact,
  trimHistory,
} from "../src/api/client.js";
import { TWIN_TURNSTILE_ACTION } from "../worker/turnstile.js";
import { TWIN_SECRET, freshIp, withQueue } from "./helpers/workerEnv.js";

/** Runs the client against the real Worker; `upstream` answers the rest. */
function connect(env, upstream = async () => Response.json({ ok: true })) {
  const ip = freshIp();
  vi.stubGlobal("fetch", async (url, init) => {
    if (!String(url).startsWith("/")) return upstream(String(url), init);
    const req = new Request(`https://azimjon.dev${url}`, init);
    req.headers.set("CF-Connecting-IP", ip);
    return worker.fetch(req, env);
  });
}

const TURNSTILE = { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "sec" };
const sse = (body) => new Response(body);
const MESSAGES = [{ role: "user", content: "Who is he?" }];
const failure = (promise) => promise.catch((error) => error);

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("against the real Worker", () => {
  it("shows nothing optional on an unconfigured site", async () => {
    connect({});
    expect(await getConfig()).toEqual({
      turnstile: { enabled: false, siteKey: null },
      twin: { enabled: false },
    });
    expect(await getPresence()).toBeNull();
    expect(await failure(createTwinSession("t"))).toMatchObject({
      code: "disabled",
      status: 503,
    });
  });

  it("opens a session and streams an answer", async () => {
    expect(TWIN_ACTION).toBe(TWIN_TURNSTILE_ACTION);
    const { env } = withQueue({
      ...TURNSTILE,
      TWIN_SESSION_SECRET: TWIN_SECRET,
      AI: {
        run: async () =>
          sse('data: {"response":"A "}\n\ndata: {"response":"student."}\n\n')
            .body,
      },
    });
    connect(env, async () =>
      Response.json({ success: true, action: TWIN_ACTION }),
    );
    const { session } = await createTwinSession("token");
    const seen = [];
    const answer = await askTwin({
      session,
      messages: MESSAGES,
      onText: (text) => seen.push(text),
    });
    expect(seen).toEqual(["A ", "A student."]);
    expect(answer).toEqual({
      text: "A student.",
      turnsLeft: 19,
      degraded: false,
    });
    expect(
      await failure(askTwin({ session: "a.b", messages: MESSAGES })),
    ).toMatchObject({ code: "sessionInvalid", status: 401 });
  });

  it("sends a contact message and reports a rejected one", async () => {
    connect({ TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1" });
    const lead = {
      name: "Visitor",
      contact: "@visitor",
      message: "Salom!",
      lang: "en",
    };
    const sent = await sendContact(lead);
    expect(sent.message).toBe("Message sent successfully.");
    expect(sent.ref).toHaveLength(6);

    const error = await failure(sendContact({ ...lead, name: "" }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      code: "validationError",
      message: "Please fill in all fields correctly.",
    });
  });
});

describe("streams", () => {
  const ask = (chunks) => {
    vi.stubGlobal("fetch", async () =>
      sse(
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk);
            controller.close();
          },
        }),
      ),
    );
    return askTwin({ session: "s", messages: MESSAGES });
  };
  const DONE = 'event: done\ndata: {"turnsLeft":3,"degraded":true}\n\n';

  it("survives chunks split anywhere, even inside a character", async () => {
    const all = new TextEncoder().encode(
      `event: delta\ndata: {"t":"Привет 👋"}\n\n${DONE}`,
    );
    const bytes = Array.from(all, (byte) => new Uint8Array([byte]));
    expect((await ask(bytes)).text).toBe("Привет 👋");
  });

  it("lets the Worker replace what it already sent", async () => {
    const text = `event: delta\ndata: {"t":"I am"}\n\nevent: replace\ndata: {"t":"No."}\n\n${DONE}`;
    expect(await ask([new TextEncoder().encode(text)])).toEqual({
      text: "No.",
      turnsLeft: 3,
      degraded: true,
    });
  });

  it("does not pass off a cut-off answer as a whole one", async () => {
    const text = 'event: delta\ndata: {"t":"half"}\n\n';
    const error = await failure(ask([new TextEncoder().encode(text)]));
    expect(error).toMatchObject({ code: "network" });
  });
});

describe("failures", () => {
  it("names a lost connection", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect((await failure(getConfig())).code).toBe("network");
  });

  it("passes an abort through untouched", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("stop", "AbortError");
    });
    expect((await failure(getConfig())).name).toBe("AbortError");
  });

  it("copes with a reply that is not JSON, and reads Retry-After", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response("<html>", {
          status: 429,
          headers: { "Retry-After": "60" },
        }),
    );
    expect(await failure(getConfig())).toMatchObject({
      code: "unknown",
      status: 429,
      retryAfter: 60,
    });
  });
});

describe("trimHistory", () => {
  it("keeps the newest messages within the Worker's limits", () => {
    const long = Array.from({ length: 30 }, (_, i) => ({
      role: i % 2 ? "user" : "assistant",
      content: `${i} ${"ж".repeat(3000)}`,
    }));
    const kept = trimHistory(long);
    expect(kept.at(-1).content.startsWith("29 ")).toBe(true);
    expect(kept.at(-1).content).toHaveLength(1000);
    expect(new TextEncoder().encode(JSON.stringify(kept)).length).toBeLessThan(
      8000,
    );
  });
});
