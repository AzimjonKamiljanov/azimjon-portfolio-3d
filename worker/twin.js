import { SYSTEM_PROMPT } from "./corpus.js";
import { faqAnswer, notAzimjon } from "./faq.js";
import {
  applySecurityHeaders,
  getClientIp,
  getMsg,
  isAllowedOrigin,
  isJsonRequest,
  jsonResponse,
  parseJsonObject,
  parseLang,
  readCappedText,
  sanitizeInput,
} from "./http.js";
import { callLink, readSecret } from "./linkClient.js";
import { checkRateLimit } from "./rateLimit.js";
import { readEvents } from "./sse.js";
import {
  TWIN_TURNSTILE_ACTION,
  getTurnstileConfig,
  verifyTurnstile,
} from "./turnstile.js";
import { SESSION_SECONDS, mintSession, readSession } from "./twinSession.js";

/**
 * The AI assistant that answers questions about Azimjon.
 *
 * The safety of this endpoint does not rest on the prompt. The model is given
 * no tools, nothing that is not already public, and no way to cause anything:
 * its output is text for the visitor who asked, and that is all it can be.
 */

// Model id and prices: developers.cloudflare.com/workers-ai/platform/pricing
// (checked 2026-12-10). Changing the model means changing the prices with it.
export const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const NEURONS_PER_INPUT_TOKEN = 9091 / 1e6;
const NEURONS_PER_OUTPUT_TOKEN = 27273 / 1e6;

const MAX_OUTPUT_TOKENS = 350;
const MODEL_TIMEOUT_MS = 15_000;

/**
 * Daily spend, in neurons. Cloudflare gives the account 10,000 a day free and
 * charges for more on a paid plan, so the ceiling stays below that whatever
 * the configuration says.
 */
const DEFAULT_DAILY_NEURONS = 5000;
const MAX_DAILY_NEURONS = 9000;

const MAX_SESSION_BYTES = 4096;
const MAX_CHAT_BYTES = 8192;
const MAX_MESSAGES = 12;
const MAX_CHARS = { user: 1000, assistant: 2000 };

/**
 * Open only with a full Turnstile configuration and a signing secret: without
 * the challenge, anyone could script the owner's AI allowance away.
 */
export function isTwinOpen(env) {
  return (
    env.TWIN_ENABLED !== "off" &&
    getTurnstileConfig(env).enabled &&
    readSecret(env, "TWIN_SESSION_SECRET") !== null
  );
}

export function dailyNeurons(env) {
  const raw = String(env.TWIN_DAILY_NEURONS ?? "").trim();
  if (!/^\d{1,6}$/.test(raw)) return DEFAULT_DAILY_NEURONS;
  return Math.min(Number(raw), MAX_DAILY_NEURONS);
}

function neurons(inputTokens, outputTokens) {
  return (
    inputTokens * NEURONS_PER_INPUT_TOKEN +
    outputTokens * NEURONS_PER_OUTPUT_TOKEN
  );
}

/** More than a call can cost: no token is ever shorter than one byte. */
function worstCase(messages) {
  const encoder = new TextEncoder();
  const tokens = messages.reduce(
    (sum, { content }) => sum + encoder.encode(content).length + 64,
    0,
  );
  return neurons(tokens, MAX_OUTPUT_TOKENS);
}

function refuse(status, key, code, extra) {
  return jsonResponse(
    { ok: false, error: getMsg("en", key), code },
    {
      status,
      turnstile: true,
      extra: { "Cache-Control": "no-store", ...extra },
    },
  );
}

/** Checks shared by both endpoints. Resolves to a refusal, or to null. */
async function gate(request, env, url, { binding, bucket, max }) {
  const isDev = env.ENVIRONMENT === "dev";
  if (!isTwinOpen(env)) {
    return jsonResponse(
      {
        ok: false,
        error: getMsg("en", "serviceUnavailable"),
        code: "disabled",
      },
      { status: 503, turnstile: getTurnstileConfig(env).enabled },
    );
  }
  if (request.method !== "POST") {
    return refuse(405, "serviceUnavailable", "methodNotAllowed");
  }
  const origin = request.headers.get("Origin");
  if (origin && !isAllowedOrigin(origin, url.host, isDev)) {
    return refuse(403, "forbiddenOrigin", "forbiddenOrigin");
  }
  if (!isJsonRequest(request)) {
    return refuse(415, "invalidJson", "invalidJson");
  }
  const rate = await checkRateLimit({
    binding,
    bucket,
    ip: getClientIp(request, isDev),
    max,
    isDev,
  });
  return rate.allowed
    ? null
    : refuse(429, "rateLimited", "rateLimited", {
        "Retry-After": String(rate.retryAfter),
      });
}

/** POST /api/twin/session — {turnstileToken} for {session, expiresIn}. */
export async function handleTwinSession(request, env, url) {
  const refusal = await gate(request, env, url, {
    binding: env.TWIN_SESSION_RATE_LIMITER,
    bucket: "twin-session",
    max: 3,
  });
  if (refusal) return refusal;

  const isDev = env.ENVIRONMENT === "dev";
  const clientIp = getClientIp(request, isDev);
  const text = await readCappedText(request, MAX_SESSION_BYTES);
  if (text === null) return refuse(413, "validationError", "validationError");
  const body = parseJsonObject(text);
  if (!body) return refuse(400, "invalidJson", "invalidJson");

  const passed = await verifyTurnstile({
    token: body.turnstileToken,
    secretKey: getTurnstileConfig(env).secretKey,
    clientIp,
    hostnames: ["azimjon.dev", "www.azimjon.dev", url.hostname],
    acceptsAction: (action) => action === TWIN_TURNSTILE_ACTION,
    isDev,
  });
  if (!passed) return refuse(403, "turnstileFailed", "turnstileFailed");

  const session = await mintSession(
    readSecret(env, "TWIN_SESSION_SECRET"),
    clientIp,
  );
  return jsonResponse(
    { ok: true, session, expiresIn: SESSION_SECONDS },
    { turnstile: true, extra: { "Cache-Control": "no-store" } },
  );
}

/** The conversation as clean {role, content} pairs, or null if malformed. */
function parseMessages(messages) {
  if (!Array.isArray(messages) || messages.length > MAX_MESSAGES) return null;
  const clean = [];
  for (const message of messages) {
    const role = message?.role;
    if (!Object.hasOwn(MAX_CHARS, role)) return null;
    const content = sanitizeInput(message.content);
    if (!content || content.length > MAX_CHARS[role]) return null;
    clean.push({ role, content });
  }
  return clean.at(-1)?.role === "user" ? clean : null;
}

/**
 * First-person claims to be Azimjon, in the three languages. The English and
 * Russian forms wait for the next character, so "I'm Azimjon's assistant"
 * passes even while it is still streaming in.
 */
const IMPERSONATION =
  /\b(?:i am|i['’]m|my name is)\s+azimjon(?=[^a-z'’])|\b(?:azimjon|kamiljanov)man\b|(?:^|[\s.,!])(?:я|меня зовут)\s*[—–-]?\s*азимжон(?=[\s.,!])/i;

const claimsToBeAzimjon = (text) => IMPERSONATION.test(text.slice(-160));

function within(ms, promise) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Model timed out")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Runs the model and passes its text to `emit` as it arrives. Resolves to what
 * the turn really cost, or to null if the model did not say.
 */
async function runModel(env, messages, emit, shouldStop) {
  const stream = await within(
    MODEL_TIMEOUT_MS,
    env.AI.run(MODEL, {
      messages,
      max_completion_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0.2,
      stream: true,
      stream_options: { include_usage: true },
      // On by default for this model, and billed as output.
      chat_template_kwargs: { enable_thinking: false },
    }),
  );

  let usage = null;
  let any = false;
  const reader = stream.getReader();
  const events = readEvents(reader);
  try {
    for (;;) {
      const { done, value } = await within(MODEL_TIMEOUT_MS, events.next());
      if (done) break;
      usage = value.usage ?? usage;
      const text = value.choices?.[0]?.delta?.content ?? value.response;
      if (typeof text === "string" && text) {
        any = true;
        emit(text);
      }
      if (shouldStop()) return null;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!any) throw new Error("Model returned no text");

  const { prompt_tokens: input, completion_tokens: output } = usage ?? {};
  return input > 0 && output > 0 ? neurons(input, output) : null;
}

/**
 * POST /api/twin/chat — {messages, lang} for a Server-Sent Events stream:
 *
 *   delta   {"t": "…"}   text to append
 *   replace {"t": "…"}   text that replaces everything so far
 *   done    {"turnsLeft": n, "degraded": bool}   always last
 *
 * `degraded` means the answer came from the fixed list, not the model.
 */
export async function handleTwinChat(request, env, url, ctx) {
  const refusal = await gate(request, env, url, {
    binding: env.TWIN_RATE_LIMITER,
    bucket: "twin",
    max: 10,
  });
  if (refusal) return refusal;

  const ip = getClientIp(request, env.ENVIRONMENT === "dev");
  const authorization = request.headers.get("Authorization") || "";
  const session = await readSession(
    readSecret(env, "TWIN_SESSION_SECRET"),
    authorization.replace(/^Bearer /i, ""),
    ip,
  );
  if (!session) return refuse(401, "turnstileFailed", "sessionInvalid");

  const text = await readCappedText(request, MAX_CHAT_BYTES);
  if (text === null) return refuse(413, "validationError", "validationError");
  const body = parseJsonObject(text);
  const history = body && parseMessages(body.messages);
  if (!history) return refuse(400, "validationError", "validationError");

  const lang = parseLang(body.lang);
  const question = history.at(-1).content;
  const messages = [{ role: "system", content: SYSTEM_PROMPT }, ...history];

  // Without the queue there is no way to enforce the cap, so no model either.
  const reserved = worstCase(messages);
  const turn =
    typeof env.AI?.run === "function"
      ? await callLink(env, "reserveTurn", {
          sid: session.sid,
          client: session.client,
          neurons: reserved,
          cap: dailyNeurons(env),
        })
      : null;

  const encoder = new TextEncoder();
  let gone = false;
  const body$ = new ReadableStream({
    async start(controller) {
      const send = (event, data) => {
        if (gone) return;
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };
      let degraded = !turn?.ok;
      let answer = "";
      let impersonated = false;

      if (turn?.ok) {
        try {
          const actual = await runModel(
            env,
            messages,
            (delta) => {
              answer += delta;
              impersonated = claimsToBeAzimjon(answer);
              if (!impersonated) send("delta", { t: delta });
            },
            () => impersonated || gone,
          );
          impersonated ||= claimsToBeAzimjon(`${answer} `);
          if (actual !== null) {
            const settle = callLink(env, "settleTurn", {
              day: turn.day,
              reserved,
              actual,
            });
            if (ctx?.waitUntil) ctx.waitUntil(settle);
            else await settle;
          }
          if (impersonated) send("replace", { t: notAzimjon(lang) });
        } catch (error) {
          // The turn stays booked at its worst-case price: what it cost is
          // unknown, and guessing low is the one mistake that bills someone.
          console.error("Twin model error:", error?.message);
          degraded = true;
        }
      }
      if (degraded) send("replace", { t: faqAnswer(question, lang) });
      send("done", { turnsLeft: turn?.turnsLeft ?? null, degraded });
      if (!gone) controller.close();
    },
    cancel() {
      gone = true;
    },
  });

  const headers = new Headers({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
  });
  applySecurityHeaders(headers, true);
  return new Response(body$, { headers });
}
