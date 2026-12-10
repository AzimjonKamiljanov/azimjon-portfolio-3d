import { sha256Hex, verify } from "./crypto.js";
import {
  getClientIp,
  jsonResponse,
  parseJsonObject,
  readCappedText,
} from "./http.js";
import { LEAD_ID } from "./lead.js";
import { callLink, hasQueue, readSecret } from "./linkClient.js";
import { checkRateLimit } from "./rateLimit.js";

/**
 * The laptop's side door: it collects queued contact messages from here, over
 * a connection it opens itself. Nothing on the site can reach the laptop.
 *
 *   GET  /internal/agent/outbox?limit=1..50&mode=available|focus|away
 *   POST /internal/agent/ack     {"ids": ["<lead id>", ...]}
 *
 * Each request is signed with AGENT_LINK_SECRET over the exact method, path,
 * query and body, plus a timestamp and a one-time nonce. Every failure returns
 * null, which the router answers exactly as it answers a path that does not
 * exist; while the secret is unset these routes do not exist at all.
 */

const CLOCK_SKEW_S = 60;
const MAX_BODY_BYTES = 4096;
const MAX_IDS = 50;
const MODES = ["available", "focus", "away"];

/** The text both sides sign. */
export async function canonicalRequest({ ts, nonce, method, target, body }) {
  return ["v1", ts, nonce, method, target, await sha256Hex(body)].join("\n");
}

/** Verifies the signature and returns the nonce, or null. */
async function authenticate(request, secret, url, body) {
  const ts = request.headers.get("X-Agent-Ts") || "";
  const nonce = request.headers.get("X-Agent-Nonce") || "";
  if (!/^\d{10}$/.test(ts)) return null;
  if (!/^[A-Za-z0-9_-]{22}$/.test(nonce)) return null;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > CLOCK_SKEW_S) return null;

  const message = await canonicalRequest({
    ts,
    nonce,
    method: request.method,
    target: url.pathname + url.search,
    body,
  });
  const signature = request.headers.get("X-Agent-Sig");
  return (await verify(secret, message, signature)) ? nonce : null;
}

function parseLimit(value) {
  const limit = /^\d{1,2}$/.test(value ?? "") ? Number(value) : 20;
  return Math.min(Math.max(limit, 1), 50);
}

export async function handleInternal(request, env, url) {
  const route = `${request.method} ${url.pathname}`;
  const isOutbox = route === "GET /internal/agent/outbox";
  if (!isOutbox && route !== "POST /internal/agent/ack") return null;

  const secret = readSecret(env, "AGENT_LINK_SECRET");
  if (!secret || !hasQueue(env)) return null;

  // Keyed by address, not globally: a flood of bad requests from elsewhere
  // must not be able to lock the laptop out.
  const { allowed } = await checkRateLimit({
    binding: env.AGENT_LINK_RATE_LIMITER,
    bucket: "internal",
    ip: getClientIp(request, false),
    max: 10,
  });
  if (!allowed) return null;

  const body = isOutbox ? "" : await readCappedText(request, MAX_BODY_BYTES);
  if (body === null) return null;
  const nonce = await authenticate(request, secret, url, body);
  if (!nonce) return null;

  let result;
  if (isOutbox) {
    const mode = url.searchParams.get("mode");
    result = await callLink(env, "pull", {
      nonce,
      limit: parseLimit(url.searchParams.get("limit")),
      mode: MODES.includes(mode) ? mode : "available",
    });
  } else {
    const ids = parseJsonObject(body)?.ids;
    const valid =
      Array.isArray(ids) &&
      ids.length <= MAX_IDS &&
      ids.every((id) => typeof id === "string" && LEAD_ID.test(id));
    if (!valid) return null;
    result = await callLink(env, "ack", { nonce, ids });
  }

  // `ok` is false for a replayed nonce; null means the queue is unavailable.
  if (!result?.ok) return null;
  return jsonResponse(result, { extra: { "Cache-Control": "no-store" } });
}
