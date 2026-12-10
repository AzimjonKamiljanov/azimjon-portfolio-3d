/**
 * Browser client for the site's Worker. No DOM and no styling: the interface
 * decides what to show.
 *
 * Every function rejects with an `ApiError`, except that an `AbortSignal`
 * rejects with the usual AbortError.
 *
 *   const { twin, turnstile } = await getConfig();
 *   if (twin.enabled) {
 *     // Render Turnstile with turnstile.siteKey and action: TWIN_ACTION.
 *     const { session } = await createTwinSession(token);
 *     await askTwin({ session, messages, lang, onText: (text) => {
 *       bubble.textContent = text;   // Never innerHTML.
 *     }});
 *   }
 *
 * Always tell the visitor they are talking to an AI, not to Azimjon.
 */

/** The Turnstile `action` the chat's widget must use; others are refused. */
export const TWIN_ACTION = "twin";

// The Worker's own limits (worker/twin.js).
const MAX_MESSAGES = 12;
const MAX_USER_CHARS = 1000;
const MAX_ASSISTANT_CHARS = 2000;
const MAX_HISTORY_BYTES = 7000;

/**
 * `code` is one of: network, rateLimited (see `retryAfter`, in seconds),
 * turnstileFailed, sessionInvalid (get a new session), disabled,
 * validationError, invalidJson, forbiddenOrigin, serviceUnavailable, unknown.
 * `message` is text from the Worker, in the visitor's language for contact.
 */
export class ApiError extends Error {
  constructor(code, { message, status = 0, retryAfter = null } = {}) {
    super(message || code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function request(path, options) {
  let res;
  try {
    res = await fetch(path, options);
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError("network");
  }
  if (res.ok) return res;

  const body = await res.json().catch(() => null);
  throw new ApiError(body?.code || "unknown", {
    message: body?.error,
    status: res.status,
    retryAfter: Number(res.headers.get("Retry-After")) || null,
  });
}

async function readJson(res) {
  try {
    return await res.json();
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError("unknown", { status: res.status });
  }
}

function post(path, body, { signal, headers } = {}) {
  return request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal,
  });
}

/**
 * @returns {Promise<{ turnstile: { enabled: boolean, siteKey: string|null },
 *                     twin: { enabled: boolean } }>}
 */
export async function getConfig({ signal } = {}) {
  const config = await readJson(await request("/api/config", { signal }));
  return {
    turnstile: config.turnstile ?? { enabled: false, siteKey: null },
    twin: config.twin ?? { enabled: false },
  };
}

/**
 * @returns {Promise<"online"|"away"|"offline"|null>} null: show nothing.
 */
export async function getPresence({ signal } = {}) {
  const body = await readJson(await request("/api/presence", { signal }));
  return body.enabled ? body.status : null;
}

/**
 * Exchanges one solved Turnstile challenge for a 30-minute, 20-turn session.
 * @returns {Promise<{ session: string, expiresIn: number }>}
 */
export async function createTwinSession(turnstileToken, { signal } = {}) {
  const res = await post("/api/twin/session", { turnstileToken }, { signal });
  const { session, expiresIn } = await readJson(res);
  return { session, expiresIn };
}

/** The newest messages that fit within the Worker's limits. */
export function trimHistory(messages) {
  const kept = [];
  const encoder = new TextEncoder();
  let bytes = 0;
  for (const { role, content } of messages.slice(-MAX_MESSAGES).reverse()) {
    const limit = role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS;
    const message = { role, content: content.slice(0, limit) };
    bytes += encoder.encode(JSON.stringify(message)).length;
    if (kept.length > 0 && bytes > MAX_HISTORY_BYTES) break;
    kept.unshift(message);
  }
  return kept;
}

/** Yields [event, data] pairs from a Server-Sent Events response. */
async function* readStream(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop();
      for (const block of blocks) {
        const match = block.match(/^event: (.*)\ndata: (.*)$/);
        if (match) yield [match[1], JSON.parse(match[2])];
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/**
 * Asks the AI assistant and streams its answer.
 *
 * `messages` is the conversation so far, ending with the visitor's question:
 * [{ role: "user"|"assistant", content }]. Older ones are trimmed to fit.
 * `onText` gets the whole answer so far each time, because the Worker can
 * replace what it has already sent.
 *
 * @returns {Promise<{ text: string, turnsLeft: number|null,
 *                     degraded: boolean }>} `degraded`: a fixed answer, not
 *   the model's. `turnsLeft` 0: offer the contact form.
 */
export async function askTwin({
  session,
  messages,
  lang = "uz",
  onText = () => {},
  signal,
}) {
  const res = await post(
    "/api/twin/chat",
    { messages: trimHistory(messages), lang },
    { signal, headers: { Authorization: `Bearer ${session}` } },
  );

  let text = "";
  try {
    for await (const [event, data] of readStream(res)) {
      if (event === "done") {
        return { text, turnsLeft: data.turnsLeft, degraded: data.degraded };
      }
      if (event === "delta") text += data.t;
      else if (event === "replace") text = data.t;
      onText(text);
    }
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError("network");
  }
  // The stream ended early: whatever arrived is not a whole answer.
  throw new ApiError("network");
}

/**
 * Sends the contact form. `website` is the hidden honeypot field's value.
 * @returns {Promise<{ message: string, ref: string|null }>}
 */
export async function sendContact(
  { name, contact, message, topic, lang, website, turnstileToken },
  { signal } = {},
) {
  const res = await post(
    "/api/contact",
    { name, contact, message, topic, lang, website, turnstileToken },
    { signal },
  );
  const body = await readJson(res);
  return { message: body.message, ref: body.ref ?? null };
}
