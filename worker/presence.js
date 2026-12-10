import { jsonResponse } from "./http.js";
import { callLink, hasAgentLink } from "./linkClient.js";

/**
 * Whether the owner's assistant is around. Off unless PRESENCE_PUBLIC is "on",
 * because even a coarse answer says something about when he is at his desk.
 */

const CACHE_MS = 30_000;

/** Per isolate, so that anonymous traffic cannot drive queue requests. */
const cache = new WeakMap();

async function readStatus(env) {
  const cached = env.AGENT_LINK && cache.get(env.AGENT_LINK);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.status;

  const answer = await callLink(env, "presence");
  const status = ["online", "away"].includes(answer?.status)
    ? answer.status
    : "offline";
  if (env.AGENT_LINK) cache.set(env.AGENT_LINK, { status, at: Date.now() });
  return status;
}

export async function handlePresence(env, turnstileEnabled) {
  const enabled = env.PRESENCE_PUBLIC === "on" && hasAgentLink(env);
  const payload = enabled
    ? { ok: true, enabled: true, status: await readStatus(env) }
    : { ok: true, enabled: false };
  return jsonResponse(payload, {
    turnstile: turnstileEnabled,
    extra: { "Cache-Control": "public, max-age=60" },
  });
}
