import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../worker.js";
import { sign } from "../worker/crypto.js";
import { canonicalRequest } from "../worker/internal.js";
import { newLeadId } from "../worker/lead.js";
import {
  BROKEN_QUEUE,
  LINK_SECRET,
  freshIp,
  withQueue,
} from "./helpers/workerEnv.js";
import vectors from "./fixtures/agent-link-vectors.json";

const MINUTE = 60_000;
const OUTBOX = "/internal/agent/outbox?limit=20&mode=available";
const ACK = "/internal/agent/ack";
const base = { AGENT_LINK_SECRET: LINK_SECRET };

let nonceCounter = 0;
const newNonce = () => String(++nonceCounter).padStart(22, "n");

async function signedRequest(
  target,
  {
    method = "GET",
    body = "",
    secret = LINK_SECRET,
    ts = Math.floor(Date.now() / 1000),
    nonce = newNonce(),
    tamper = {},
  } = {},
) {
  const signature = await sign(
    secret,
    await canonicalRequest({ ts, nonce, method, target, body }),
  );
  return new Request(`https://azimjon.dev${tamper.target ?? target}`, {
    method,
    headers: {
      "CF-Connecting-IP": freshIp(),
      "X-Agent-Ts": String(ts),
      "X-Agent-Nonce": nonce,
      "X-Agent-Sig": signature,
      ...tamper.headers,
    },
    ...(method === "POST" ? { body: tamper.body ?? body } : {}),
  });
}

const call = async (env, ...args) =>
  worker.fetch(await signedRequest(...args), env);

/** A refusal has to look exactly like a path that does not exist. */
async function expectNotFound(res, env) {
  const unknown = await worker.fetch(
    new Request("https://azimjon.dev/no-such-path"),
    env,
  );
  expect(res.status).toBe(404);
  expect([...res.headers]).toEqual([...unknown.headers]);
  expect(await res.text()).toBe(await unknown.text());
  expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
}

async function withLead() {
  const ctx = withQueue(base);
  const lead = { id: newLeadId(), type: "contact.v1", message: "Salom" };
  await ctx.object.enqueue({ lead });
  return { ...ctx, lead };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-10T09:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("signature format", () => {
  it.each(vectors.cases)("matches the published vector: $name", async (v) => {
    expect(await sign(vectors.secret, await canonicalRequest(v))).toBe(
      v.signature,
    );
  });
});

describe("W6: /internal/agent", () => {
  it("hands over queued messages to a correctly signed request", async () => {
    const { env, lead } = await withLead();
    const res = await call(env, OUTBOX);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, items: [lead], more: false });
  });

  it("keeps a message until it is acknowledged", async () => {
    const { env, lead } = await withLead();
    await call(env, OUTBOX);
    const body = JSON.stringify({ ids: [lead.id] });
    const ack = await call(env, ACK, { method: "POST", body });
    expect(await ack.json()).toEqual({ ok: true, acked: 1 });
    const after = await call(env, OUTBOX);
    expect((await after.json()).items).toEqual([]);
  });

  it("does not lose a pending Telegram retry when acknowledged", async () => {
    const { env, object, storage } = withQueue({
      ...base,
      TELEGRAM_BOT_TOKEN: "t",
      TELEGRAM_CHAT_ID: "1",
    });
    const id = newLeadId();
    await object.enqueue({ lead: { id } });
    await call(env, ACK, {
      method: "POST",
      body: JSON.stringify({ ids: [id] }),
    });
    expect(storage.keys("lead:")).toHaveLength(1);
    expect((await (await call(env, OUTBOX)).json()).items).toEqual([]);
    await object.delivered({ id, ok: true });
    expect(storage.keys("lead:")).toHaveLength(0);
  });

  it("limits a page and says there is more", async () => {
    const { env, object } = await withLead();
    await object.enqueue({ lead: { id: newLeadId() } });
    const res = await call(env, "/internal/agent/outbox?limit=1");
    expect(await res.json()).toMatchObject({ items: [{}], more: true });
  });

  const now = () => Math.floor(Date.now() / 1000);
  it.each([
    ["another secret", () => ({ secret: "x".repeat(40) })],
    ["an old timestamp", () => ({ ts: now() - 61 })],
    ["a future timestamp", () => ({ ts: now() + 61 })],
    ["a malformed timestamp", () => ({ ts: "soon" })],
    ["a short nonce", () => ({ nonce: "abc" })],
    [
      "a changed query",
      () => ({ tamper: { target: "/internal/agent/outbox?limit=50" } }),
    ],
    [
      "a pairing-style bearer token instead of a signature",
      () => ({
        tamper: {
          headers: { "X-Agent-Sig": "", Authorization: "Bearer pairing" },
        },
      }),
    ],
  ])("answers 404 to %s", async (_name, options) => {
    const { env } = await withLead();
    await expectNotFound(await call(env, OUTBOX, options()), env);
  });

  it("answers 404 with no headers at all", async () => {
    const { env } = await withLead();
    const req = new Request(`https://azimjon.dev${OUTBOX}`, {
      headers: { "CF-Connecting-IP": freshIp() },
    });
    await expectNotFound(await worker.fetch(req, env), env);
  });

  it("answers 404 to a replay, on either route", async () => {
    const { env, lead, storage } = await withLead();
    const nonce = newNonce();
    expect((await call(env, OUTBOX, { nonce })).status).toBe(200);
    await expectNotFound(await call(env, OUTBOX, { nonce }), env);
    const body = JSON.stringify({ ids: [lead.id] });
    await expectNotFound(
      await call(env, ACK, { method: "POST", body, nonce }),
      env,
    );
    expect(storage.keys("lead:")).toHaveLength(1);
  });

  it("remembers a nonce for as long as its timestamp is valid", async () => {
    const { env } = await withLead();
    const options = { nonce: newNonce(), ts: now() + 60 };
    expect((await call(env, OUTBOX, options)).status).toBe(200);
    vi.setSystemTime(Date.now() + 2 * MINUTE);
    await expectNotFound(await call(env, OUTBOX, options), env);
  });

  it("does not record the nonce of an unsigned request", async () => {
    const { env, storage } = await withLead();
    await call(env, OUTBOX, { secret: "x".repeat(40) });
    expect(storage.keys("nonce:")).toHaveLength(0);
  });

  it.each([
    ["a changed body", JSON.stringify({ ids: [] }), '{"ids":["x"]}'],
    ["ids that are not lead ids", '{"ids":["link"]}'],
    ["a body that is not JSON", "nope"],
    ["too many ids", JSON.stringify({ ids: Array(51).fill(newLeadId()) })],
    ["an oversize body", JSON.stringify({ ids: [], pad: "x".repeat(5000) })],
  ])("ack answers 404 to %s", async (_name, body, sent) => {
    const { env } = await withLead();
    const tamper = sent ? { body: sent } : {};
    await expectNotFound(
      await call(env, ACK, { method: "POST", body, tamper }),
      env,
    );
  });

  it.each([
    ["the secret is unset", () => withQueue({}).env],
    [
      "the secret is too short",
      () => withQueue({ AGENT_LINK_SECRET: "short" }).env,
    ],
    ["the queue binding is missing", () => ({ ...base })],
    ["the queue fails", () => ({ ...base, AGENT_LINK: BROKEN_QUEUE })],
    [
      "the rate limit is spent",
      () => ({
        ...withQueue(base).env,
        AGENT_LINK_RATE_LIMITER: { limit: async () => ({ success: false }) },
      }),
    ],
  ])("does not exist when %s", async (_name, makeEnv) => {
    const env = makeEnv();
    const secret = env.AGENT_LINK_SECRET || LINK_SECRET;
    await expectNotFound(await call(env, OUTBOX, { secret }), env);
  });

  it.each([
    ["POST", OUTBOX],
    ["GET", ACK],
    ["GET", "/internal/"],
  ])("answers 404 to %s %s", async (method, target) => {
    const { env } = await withLead();
    await expectNotFound(await call(env, target, { method }), env);
  });
});

describe("W10: GET /api/presence", () => {
  const presence = async (env) =>
    (
      await worker.fetch(new Request("https://azimjon.dev/api/presence"), env)
    ).json();

  /** Heartbeats every minute for `minutes`. */
  async function connect(object, minutes, mode = "available") {
    for (let i = 0; i <= minutes; i++) {
      object.pull({ nonce: newNonce(), limit: 1, mode });
      if (i < minutes) vi.setSystemTime(Date.now() + MINUTE);
    }
  }

  it("is off by default, even with a laptop connected", async () => {
    const { env, object } = withQueue(base);
    await connect(object, 10);
    expect(await presence(env)).toEqual({ ok: true, enabled: false });
  });

  const PUBLIC = { ...base, PRESENCE_PUBLIC: "on" };
  it.each([
    ["available", "online"],
    ["focus", "away"],
    ["away", "away"],
  ])("mode %s is shown as %s and nothing else", async (mode, status) => {
    const { env, object } = withQueue(PUBLIC);
    await connect(object, 10, mode);
    expect(await presence(env)).toEqual({ ok: true, enabled: true, status });
  });

  it("does not react to a laptop that has only just appeared", async () => {
    const { env, object } = withQueue(PUBLIC);
    await connect(object, 4);
    expect((await presence(env)).status).toBe("offline");
  });

  it("goes offline ten minutes after the last heartbeat", async () => {
    const { env, object } = withQueue(PUBLIC);
    await connect(object, 10);
    vi.setSystemTime(Date.now() + 10 * MINUTE + 1);
    expect((await presence(env)).status).toBe("offline");
  });

  it("reads offline when the queue is unavailable", async () => {
    const env = { ...PUBLIC, AGENT_LINK: { ...BROKEN_QUEUE } };
    expect((await presence(env)).status).toBe("offline");
  });

  it("asks the queue at most once per cache window", async () => {
    const { env, object } = withQueue(PUBLIC);
    const spy = vi.spyOn(object, "presence");
    for (let i = 0; i < 5; i++) await presence(env);
    expect(spy).toHaveBeenCalledOnce();
  });

  it("rejects other methods", async () => {
    const res = await worker.fetch(
      new Request("https://azimjon.dev/api/presence", { method: "POST" }),
      {},
    );
    expect(res.status).toBe(405);
  });
});
