import { hasTelegram, sendLead } from "./telegram.js";
import { hasAgentLink } from "./linkClient.js";

/**
 * The single Durable Object behind the site: the contact queue, the laptop's
 * heartbeat, the replay guard and the AI budget.
 *
 * Every operation below is synchronous from its first read to its last write,
 * so the runtime's input gate makes each one atomic. The one exception, the
 * Telegram retry in `alarm`, re-reads its record after waiting.
 *
 * It is reached through `fetch` with `{ op, args }` (see linkClient.js) rather
 * than RPC, so this module needs no `cloudflare:workers` import and can be
 * loaded by the plain Node test suite.
 *
 * Keys: lead:<ulid>  nonce:<nonce>  count:<utc day>:<name>  link
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const MAX_LEADS = 1000;
const LEAD_TTL = 30 * DAY;
/** Waits before each Telegram retry; the list's length is the retry limit. */
const RETRY_WAITS = [1, 5, 30, 120, 720].map((m) => m * MINUTE);

/** A signed request is accepted for up to 2 minutes after it is first seen. */
const NONCE_TTL = 3 * MINUTE;

/** No heartbeat for this long means the laptop is offline. */
const OFFLINE_AFTER = 10 * MINUTE;
/** A laptop must stay connected this long before the site says so. */
const ONLINE_AFTER = 5 * MINUTE;

const SESSION_TURNS = 20;
const CLIENT_TURNS_PER_DAY = 60;

const utcDay = (now) => new Date(now).toISOString().slice(0, 10);

export class AgentLink {
  constructor(ctx, env) {
    this.storage = ctx.storage;
    this.kv = ctx.storage.kv;
    this.env = env;
  }

  async fetch(request) {
    const { op, args } = await request.json();
    switch (op) {
      case "enqueue":
        return Response.json(await this.enqueue(args));
      case "delivered":
        return Response.json(await this.delivered(args));
      case "pull":
        return Response.json(this.pull(args));
      case "ack":
        return Response.json(await this.ack(args));
      case "presence":
        return Response.json(this.presence());
      case "reserveTurn":
        return Response.json(this.reserveTurn(args));
      case "settleTurn":
        return Response.json(this.settleTurn(args));
      default:
        return new Response(null, { status: 400 });
    }
  }

  // ---- contact queue ------------------------------------------------------

  leads() {
    return [...this.kv.list({ prefix: "lead:" })];
  }

  async enqueue({ lead }) {
    const now = Date.now();
    const stored = this.leads();
    if (stored.length >= MAX_LEADS) {
      // Make room only by dropping what the owner has already received.
      const delivered = stored.find(([, record]) => record.tg === "sent");
      if (!delivered) return { ok: false };
      this.kv.delete(delivered[0]);
    }
    this.kv.put(`lead:${lead.id}`, {
      lead,
      tg: hasTelegram(this.env) ? "pending" : "none",
      attempts: 0,
      // The Worker sends it right away; this only fires if that never reports.
      nextAttempt: now + MINUTE,
      expires: now + LEAD_TTL,
      acked: false,
    });
    await this.schedule();
    return { ok: true };
  }

  /** Records whether a Telegram attempt worked. */
  async delivered({ id, ok }) {
    const key = `lead:${id}`;
    const record = this.kv.get(key);
    if (!record) return { ok: true };

    if (ok) {
      record.tg = "sent";
    } else {
      const wait = RETRY_WAITS[record.attempts];
      record.attempts++;
      if (wait === undefined) {
        record.tg = "failed";
        console.error(`Lead ${id}: Telegram delivery gave up.`);
      } else {
        record.nextAttempt = Date.now() + wait;
      }
    }

    // Personal data is not kept once nobody is still waiting for it.
    const wanted =
      record.tg === "pending" ||
      (!record.acked && (record.tg === "failed" || hasAgentLink(this.env)));
    if (wanted) this.kv.put(key, record);
    else this.kv.delete(key);

    await this.schedule();
    return { ok: true };
  }

  pull({ nonce, limit, mode }) {
    if (!this.useNonce(nonce)) return { ok: false };
    this.heartbeat(mode);
    const waiting = this.leads()
      .map(([, record]) => record)
      .filter((record) => !record.acked);
    return {
      ok: true,
      items: waiting.slice(0, limit).map((record) => record.lead),
      more: waiting.length > limit,
    };
  }

  async ack({ nonce, ids }) {
    if (!this.useNonce(nonce)) return { ok: false };
    let acked = 0;
    for (const id of ids) {
      const key = `lead:${id}`;
      const record = this.kv.get(key);
      if (!record || record.acked) continue;
      acked++;
      if (record.tg === "pending") this.kv.put(key, { ...record, acked: true });
      else this.kv.delete(key);
    }
    await this.schedule();
    return { ok: true, acked };
  }

  async alarm() {
    const now = Date.now();
    for (const [key, record] of this.leads()) {
      if (record.expires <= now) {
        this.kv.delete(key);
      } else if (record.tg === "pending" && record.nextAttempt <= now) {
        const ok = await sendLead(this.env, record.lead);
        await this.delivered({ id: record.lead.id, ok });
      }
    }
    await this.schedule();
  }

  /** Wakes the object for the next retry or expiry, if there is one. */
  async schedule() {
    const times = this.leads().map(([, record]) =>
      record.tg === "pending"
        ? Math.min(record.nextAttempt, record.expires)
        : record.expires,
    );
    if (times.length > 0) {
      await this.storage.setAlarm(Math.max(Math.min(...times), Date.now() + 1));
    }
  }

  // ---- laptop link --------------------------------------------------------

  /** True the first time a nonce is seen. Callers verify its signature first. */
  useNonce(nonce) {
    const now = Date.now();
    for (const [key, expires] of [...this.kv.list({ prefix: "nonce:" })]) {
      if (expires <= now) this.kv.delete(key);
    }
    const key = `nonce:${nonce}`;
    if (this.kv.get(key) !== undefined) return false;
    this.kv.put(key, now + NONCE_TTL);
    return true;
  }

  heartbeat(mode) {
    const now = Date.now();
    const link = this.kv.get("link");
    const continuous = link && now - link.lastPull <= OFFLINE_AFTER;
    this.kv.put("link", {
      lastPull: now,
      since: continuous ? link.since : now,
      mode,
    });
  }

  /** Deliberately coarse: no times, and slow to change in either direction. */
  presence() {
    const now = Date.now();
    const link = this.kv.get("link");
    if (
      !link ||
      now - link.lastPull > OFFLINE_AFTER ||
      now - link.since < ONLINE_AFTER
    ) {
      return { status: "offline" };
    }
    return { status: link.mode === "available" ? "online" : "away" };
  }

  // ---- AI budget ----------------------------------------------------------

  /**
   * Books a chat turn at its worst-case price before the model is called, so
   * concurrent turns can never overspend the day's cap together.
   */
  reserveTurn({ sid, client, neurons, cap }) {
    const now = Date.now();
    const day = utcDay(now);
    const spentKey = `count:${day}:neurons`;
    const sidKey = `count:${day}:sid:${sid}`;
    const clientKey = `count:${day}:client:${client}`;

    const spent = this.kv.get(spentKey) ?? 0;
    const sidTurns = this.kv.get(sidKey) ?? 0;
    const clientTurns = this.kv.get(clientKey) ?? 0;
    const turnsLeft = Math.max(0, SESSION_TURNS - sidTurns);

    if (turnsLeft === 0 || clientTurns >= CLIENT_TURNS_PER_DAY) {
      return { ok: false, turnsLeft: 0 };
    }
    if (spent + neurons > cap) return { ok: false, turnsLeft };

    if (spent === 0) {
      // First turn of a day: forget the counters of earlier ones.
      const today = `count:${day}:`;
      for (const [key] of [...this.kv.list({ prefix: "count:" })]) {
        if (!key.startsWith(today)) this.kv.delete(key);
      }
    }
    this.kv.put(spentKey, spent + neurons);
    this.kv.put(sidKey, sidTurns + 1);
    this.kv.put(clientKey, clientTurns + 1);
    return { ok: true, day, turnsLeft: turnsLeft - 1 };
  }

  /** Replaces a turn's worst-case price with what it really cost. */
  settleTurn({ day, reserved, actual }) {
    const key = `count:${day}:neurons`;
    const spent = this.kv.get(key);
    if (spent !== undefined) {
      this.kv.put(key, Math.max(0, spent - reserved + actual));
    }
    return { ok: true };
  }
}
