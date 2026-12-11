import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../worker.js";
import { LEAD_ID, newLeadId } from "../worker/lead.js";
import {
  BROKEN_QUEUE,
  LINK_SECRET,
  freshIp,
  withQueue,
} from "./helpers/workerEnv.js";

const TELEGRAM = { TELEGRAM_BOT_TOKEN: "tok", TELEGRAM_CHAT_ID: "1" };
const LINK = { AGENT_LINK_SECRET: LINK_SECRET };
const MINUTE = 60_000;

const post = (env, ctx, body = {}) =>
  worker.fetch(
    new Request("https://azimjon.dev/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": freshIp(),
      },
      body: JSON.stringify({
        name: "Visitor <b>",
        contact: "visitor@example.com",
        message: "Salom!",
        ...body,
      }),
    }),
    env,
    ctx,
  );

/** Telegram stub: `works` can be flipped between calls. */
function telegram(works) {
  const state = { works, texts: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, init) => {
      state.texts.push(JSON.parse(init.body).text);
      return Response.json(
        { ok: state.works },
        { status: state.works ? 200 : 500 },
      );
    }),
  );
  return state;
}

const onlyLead = (storage) => storage.kv.list({ prefix: "lead:" })[0]?.[1];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T09:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("W9: contact delivery", () => {
  it("queue ok, Telegram down: accepts, keeps the message, plans a retry", async () => {
    telegram(false);
    const { env, storage } = withQueue(TELEGRAM);
    const res = await post(env);
    expect(res.status).toBe(200);
    expect(onlyLead(storage)).toMatchObject({ tg: "pending", attempts: 1 });
    expect(storage.alarm).toBe(Date.now() + MINUTE);
  });

  it("queue down, Telegram ok: accepts, as before the queue existed", async () => {
    telegram(true);
    const res = await post({ ...TELEGRAM, AGENT_LINK: BROKEN_QUEUE });
    expect(res.status).toBe(200);
  });

  it("both down: tells the visitor it failed", async () => {
    telegram(false);
    const res = await post({ ...TELEGRAM, AGENT_LINK: BROKEN_QUEUE });
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe("serviceUnavailable");
  });

  it("refuses when nobody could ever receive the message", async () => {
    const { env, storage } = withQueue({});
    expect((await post(env)).status).toBe(500);
    expect(storage.keys("lead:")).toHaveLength(0);
  });

  it("stores before it sends, and answers without waiting for Telegram", async () => {
    const { env, storage } = withQueue(TELEGRAM);
    let storedWhenSent;
    let release;
    vi.stubGlobal("fetch", async () => {
      storedWhenSent = storage.keys("lead:").length;
      await new Promise((resolve) => (release = resolve));
      return Response.json({ ok: true });
    });
    const pending = [];
    const res = await post(env, { waitUntil: (p) => pending.push(p) });
    expect(res.status).toBe(200);
    expect(storedWhenSent).toBe(1);
    release();
    await Promise.all(pending);
  });

  it("stores no IP address or Turnstile token", async () => {
    telegram(false);
    const { env, storage } = withQueue(TELEGRAM);
    await post(env, undefined, { "cf-turnstile-response": "secret-token" });
    const text = JSON.stringify(onlyLead(storage));
    expect(text).not.toMatch(/2001:db8|secret-token/);
  });

  it("escapes visitor HTML in the Telegram message", async () => {
    const tg = telegram(true);
    await post(withQueue(TELEGRAM).env);
    expect(tg.texts[0]).toContain("Visitor &lt;b&gt;");
  });
});

describe("queue retention", () => {
  it("forgets a delivered message when no laptop collects the queue", async () => {
    telegram(true);
    const { env, storage } = withQueue(TELEGRAM);
    await post(env);
    expect(storage.keys("lead:")).toHaveLength(0);
  });

  it("keeps a delivered message for the laptop when there is one", async () => {
    telegram(true);
    const { env, storage } = withQueue({ ...TELEGRAM, ...LINK });
    await post(env);
    expect(onlyLead(storage).tg).toBe("sent");
  });

  it("retries on the alarm and stops once Telegram recovers", async () => {
    const tg = telegram(false);
    const { env, storage, object } = withQueue(TELEGRAM);
    await post(env);

    await object.alarm(); // Not due yet.
    expect(tg.texts).toHaveLength(1);

    vi.setSystemTime(storage.alarm);
    tg.works = true;
    await object.alarm();
    expect(tg.texts).toHaveLength(2);
    expect(storage.keys("lead:")).toHaveLength(0);
  });

  it("gives up after a fixed number of attempts but keeps the message", async () => {
    const tg = telegram(false);
    const { env, storage, object } = withQueue(TELEGRAM);
    await post(env);
    for (let i = 0; i < 12; i++) {
      vi.setSystemTime(Date.now() + 24 * 60 * MINUTE);
      await object.alarm();
    }
    expect(tg.texts).toHaveLength(6);
    expect(onlyLead(storage).tg).toBe("failed");
  });

  it("deletes everything after 30 days", async () => {
    telegram(false);
    const { env, storage, object } = withQueue(TELEGRAM);
    await post(env);
    vi.setSystemTime(Date.now() + 30 * 24 * 60 * MINUTE);
    await object.alarm();
    expect(storage.keys("lead:")).toHaveLength(0);
  });

  it("when full, drops only messages the owner already has", async () => {
    const { object, storage } = withQueue({ ...TELEGRAM, ...LINK });
    for (let i = 0; i < 1000; i++) {
      storage.kv.put(`lead:${String(i).padStart(4, "0")}`, {
        lead: {},
        tg: i === 5 ? "sent" : "pending",
        nextAttempt: Date.now(),
        expires: Date.now() + MINUTE,
      });
    }
    const add = () => object.enqueue({ lead: { id: newLeadId() } });
    expect(await add()).toEqual({ ok: true });
    expect(storage.kv.get("lead:0005")).toBeUndefined();
    expect(await add()).toEqual({ ok: false });
  });
});

describe("lead ids", () => {
  it("are valid and sort by time", () => {
    const early = newLeadId(1_000);
    const late = newLeadId(2_000_000_000_000);
    expect(early).toMatch(LEAD_ID);
    expect(late).toMatch(LEAD_ID);
    expect(early < late).toBe(true);
  });
});
