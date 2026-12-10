/** How the Worker talks to the AgentLink Durable Object. */

const MIN_SECRET_CHARS = 32;

/** A secret's value, or null when it is missing or too short to be one. */
export function readSecret(env, name) {
  const value = env?.[name];
  return typeof value === "string" && value.trim().length >= MIN_SECRET_CHARS
    ? value.trim()
    : null;
}

/** Whether a laptop is configured to collect the contact queue. */
export function hasAgentLink(env) {
  return readSecret(env, "AGENT_LINK_SECRET") !== null;
}

export function hasQueue(env) {
  return typeof env?.AGENT_LINK?.idFromName === "function";
}

/**
 * Calls one Durable Object operation. Resolves to its answer, or to null when
 * the binding is missing or the object fails; callers decide what that means.
 */
export async function callLink(env, op, args = {}) {
  if (!hasQueue(env)) return null;
  try {
    const stub = env.AGENT_LINK.get(env.AGENT_LINK.idFromName("main"));
    const res = await stub.fetch("https://agent-link/", {
      method: "POST",
      body: JSON.stringify({ op, args }),
    });
    return res.ok ? await res.json() : null;
  } catch (error) {
    console.error(`AgentLink ${op} failed:`, error?.message);
    return null;
  }
}
