import {
  declaresOversize,
  getClientIp,
  getCorsHeaders,
  getMsg,
  isAllowedOrigin,
  isJsonRequest,
  jsonResponse,
  parseJsonObject,
  parseLang,
  readCappedText,
  sanitizeInput,
} from "./http.js";
import { createLead } from "./lead.js";
import { callLink, hasAgentLink, hasQueue } from "./linkClient.js";
import { checkRateLimit } from "./rateLimit.js";
import { hasTelegram, sendLead } from "./telegram.js";
import {
  TWIN_TURNSTILE_ACTION,
  getTurnstileConfig,
  verifyTurnstile,
} from "./turnstile.js";

const MAX_CONTACT_BYTES = 10240;

export async function handleContact(request, env, url, ctx) {
  const isDev = env.ENVIRONMENT === "dev";
  const origin = request.headers.get("Origin");
  const corsHeaders = getCorsHeaders(origin, url.host, isDev);
  const turnstile = getTurnstileConfig(env);
  const reply = (payload, status, extra) =>
    jsonResponse(payload, {
      status,
      cors: corsHeaders,
      turnstile: turnstile.enabled,
      extra,
    });
  const fail = (lang, key, status, extra) =>
    reply({ ok: false, error: getMsg(lang, key), code: key }, status, extra);

  // 1. Origin verification
  if (origin && !isAllowedOrigin(origin, url.host, isDev)) {
    return jsonResponse(
      {
        ok: false,
        error: getMsg("uz", "forbiddenOrigin"),
        code: "forbiddenOrigin",
      },
      { status: 403, turnstile: turnstile.enabled },
    );
  }

  // 2. Strict Content-Type check
  if (!isJsonRequest(request)) {
    return fail("uz", "invalidJson", 415);
  }

  // 3. Cheap early rejection; the authoritative cap is applied on the bytes
  //    actually read, below.
  if (declaresOversize(request, MAX_CONTACT_BYTES)) {
    return fail("uz", "validationError", 413);
  }

  // 4. Rate limiting
  const clientIp = getClientIp(request, isDev);
  const rate = await checkRateLimit({
    binding: env.RATE_LIMITER,
    bucket: "contact",
    ip: clientIp,
    max: 5,
    isDev,
  });
  if (!rate.allowed) {
    return fail("uz", "rateLimited", 429, {
      "Retry-After": String(rate.retryAfter),
    });
  }

  // 5. Read the body under a hard byte cap, then parse.
  const raw = await readCappedText(request, MAX_CONTACT_BYTES);
  if (raw === null) return fail("uz", "validationError", 413);
  const body = parseJsonObject(raw);
  if (!body) return fail("uz", "invalidJson", 400);

  // 6. Language of the reply
  const lang = parseLang(body.lang);

  // 7. Honeypot check (anti-bot trap)
  if (body._hp || body.website || body.honeypot) {
    // Silently accept without transmitting spam
    return reply({ ok: true, message: getMsg(lang, "success") }, 200);
  }

  // 8. Turnstile verification, only when the challenge is fully configured.
  if (turnstile.enabled) {
    const passed = await verifyTurnstile({
      token: body["cf-turnstile-response"] || body.turnstileToken,
      secretKey: turnstile.secretKey,
      clientIp,
      hostnames: ["azimjon.dev", "www.azimjon.dev", url.hostname],
      // Any widget may submit the form except the one that opens an AI chat
      // session, whose tokens must stay worth exactly one session.
      acceptsAction: (action) => action !== TWIN_TURNSTILE_ACTION,
      isDev,
    });
    if (!passed) return fail(lang, "turnstileFailed", 400);
  }

  // 9. Input sanitization and validation
  const name = sanitizeInput(body.name);
  const contact = sanitizeInput(body.contact);
  const rawMessage = sanitizeInput(body.message);
  const topic = sanitizeInput(body.topic);

  const actualBody = rawMessage.replace(/^\[.*?\]\s*/, "").trim();
  const topicFromMsg = rawMessage.match(/^\[(.*?)\]/)?.[1] || "";
  const finalTopic = sanitizeInput(topic || topicFromMsg);

  if (
    !name ||
    name.length < 2 ||
    name.length > 100 ||
    !contact ||
    contact.length < 3 ||
    contact.length > 100 ||
    !actualBody ||
    actualBody.length < 3 ||
    rawMessage.length > 2500
  ) {
    return fail(lang, "validationError", 400);
  }

  // 10. Contact type identification
  let kind = "phone";
  if (contact.startsWith("@")) kind = "tg";
  else if (contact.includes("@")) kind = "email";

  // 11. Someone has to be able to receive this, or accepting it is a lie.
  const telegram = hasTelegram(env);
  if (!telegram && !(hasQueue(env) && hasAgentLink(env))) {
    console.error(
      "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in environment.",
    );
    return fail(lang, "serviceUnavailable", 500);
  }

  const lead = createLead({
    lang,
    name,
    kind,
    contact,
    topic: finalTopic,
    message: rawMessage,
    country: request.cf?.country,
    turnstile: turnstile.enabled,
  });
  const accepted = () =>
    reply(
      { ok: true, message: getMsg(lang, "success"), ref: lead.id.slice(-6) },
      200,
    );

  // 12. Queue first: once stored, the message survives a Telegram outage (the
  //     queue retries it), so the visitor does not have to wait for Telegram.
  const queued = await callLink(env, "enqueue", { lead });
  if (queued?.ok) {
    if (telegram) {
      const delivery = sendLead(env, lead).then((ok) =>
        callLink(env, "delivered", { id: lead.id, ok }),
      );
      if (ctx?.waitUntil) ctx.waitUntil(delivery);
      else await delivery;
    }
    return accepted();
  }

  // 13. No queue: Telegram alone decides, as it always has.
  if (telegram && (await sendLead(env, lead))) return accepted();
  return fail(lang, "serviceUnavailable", 502);
}
