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
import { checkRateLimit } from "./rateLimit.js";
import {
  TWIN_TURNSTILE_ACTION,
  getTurnstileConfig,
  verifyTurnstile,
} from "./turnstile.js";

// Strict HTML escaping for Telegram messages
function escapeTg(str) {
  if (typeof str !== "string") return "";
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const MAX_CONTACT_BYTES = 10240;

export async function handleContact(request, env, url) {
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
  let detectedType = "phone";
  if (contact.includes("@") && !contact.startsWith("@")) {
    detectedType = "email";
  } else if (contact.startsWith("@")) {
    detectedType = "tg";
  } else if (/^\+?\d[\d\s\-()]{6,}$/.test(contact)) {
    detectedType = "phone";
  }

  const typeLabels = {
    tg: "Telegram (@username)",
    email: "Email Manzil",
    phone: "Telefon Raqam",
  };
  const currentTypeLabel = typeLabels[detectedType] || "Aloqa Manzili";

  const dateStr = `${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`;

  // 11. Format Telegram message (guaranteed <= 4096 chars)
  let safeMessage = rawMessage;
  if (safeMessage.length > 2000) {
    safeMessage = `${safeMessage.slice(0, 2000)}... [truncated]`;
  }

  const tgLines = [
    "🌌 <b>YANGI MUROJAAT (3D Portfolio Moon Terminal)</b>",
    "",
    `👤 <b>F.I.SH / Ismi:</b> ${escapeTg(name)}`,
    `📡 <b>Aloqa Turi:</b> ${escapeTg(currentTypeLabel)}`,
    `📱 <b>Aloqa Manzili:</b> ${escapeTg(contact)}`,
  ];
  if (finalTopic) tgLines.push(`🎯 <b>Mavzu:</b> ${escapeTg(finalTopic)}`);
  tgLines.push(
    `📝 <b>Xabar Matni:</b>\n${escapeTg(safeMessage)}`,
    "",
    `⏱ <b>Vaqt:</b> ${dateStr}`,
    `🌐 <b>Til:</b> ${escapeTg(lang.toUpperCase())}`,
  );
  const tgText = tgLines.join("\n");

  // Inline action buttons
  const inlineButtons = [];
  if (detectedType === "tg") {
    const uname = contact.replace(/^@/, "").trim();
    if (/^[a-zA-Z0-9_]{3,32}$/.test(uname)) {
      inlineButtons.push([
        { text: "Telegramda Bog'lanish", url: `https://t.me/${uname}` },
        {
          text: "⚡ Javob Qaytarish (Bot)",
          callback_data: `reply_lead_tg_${uname.slice(0, 35)}`,
        },
      ]);
    }
  } else if (detectedType === "email") {
    const cleanEmail = contact.trim();
    const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(cleanEmail)}&su=${encodeURIComponent("Azimjon Kamiljanovdan javob")}`;
    inlineButtons.push([
      { text: "📧 Gmail orqali yozish", url: gmailComposeUrl },
      {
        text: "⚡ Javob Qaytarish (Bot)",
        callback_data: `reply_lead_email_${cleanEmail.replace(/[^a-zA-Z0-9@._-]/g, "").slice(0, 35)}`,
      },
    ]);
  } else {
    const phoneNum = contact.replace(/[^+\d]/g, "");
    if (phoneNum.length >= 7) {
      inlineButtons.push([
        {
          text: "📞 Javob Qaytarish (Bot)",
          callback_data: `reply_lead_phone_${phoneNum.slice(0, 35)}`,
        },
      ]);
    }
  }
  inlineButtons.push([
    {
      text: "📞 Favqulodda Qo'ng'iroq (@CyberAgentNexus)",
      url: "https://t.me/CyberAgentNexus",
    },
  ]);

  // 12. Telegram API dispatch — env vars only, no fallback defaults.
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    console.error(
      "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in environment.",
    );
    return fail(lang, "serviceUnavailable", 500);
  }

  try {
    const tgRes = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          chat_id: chatId,
          text: tgText,
          parse_mode: "HTML",
          reply_markup: { inline_keyboard: inlineButtons },
        }),
      },
    );

    const tgData = await tgRes.json();
    if (tgRes.ok && tgData.ok) {
      return reply({ ok: true, message: getMsg(lang, "success") }, 200);
    }

    console.error("Telegram API error status:", tgRes.status);
    return fail(lang, "serviceUnavailable", 502);
  } catch {
    console.error("Telegram dispatch error");
    return fail(lang, "serviceUnavailable", 500);
  }
}
