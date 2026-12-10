import {
  getCorsHeaders,
  getMsg,
  isAllowedOrigin,
  jsonResponse,
  sanitizeInput,
} from "./http.js";
import { checkRateLimit } from "./rateLimit.js";
import { getTurnstileConfig, verifyTurnstile } from "./turnstile.js";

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

  // 1. Origin verification
  if (origin && !isAllowedOrigin(origin, url.host, isDev)) {
    return jsonResponse(
      { ok: false, error: getMsg("uz", "forbiddenOrigin") },
      { status: 403, turnstile: turnstile.enabled },
    );
  }

  // 2. Strict Content-Type check
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return reply({ ok: false, error: getMsg("uz", "invalidJson") }, 415);
  }

  // 3. Declared payload size check. A request may omit Content-Length
  //    (chunked transfer), so this is only the cheap early rejection; the
  //    authoritative cap is applied on the bytes actually read, below.
  const declaredLength = Number.parseInt(
    request.headers.get("content-length") || "0",
    10,
  );
  if (Number.isFinite(declaredLength) && declaredLength > MAX_CONTACT_BYTES) {
    return reply({ ok: false, error: getMsg("uz", "validationError") }, 413);
  }

  // 4. Client IP resolution (do not trust x-forwarded-for)
  const clientIp =
    request.headers.get("cf-connecting-ip") ||
    (isDev ? "127.0.0.1" : "0.0.0.0");

  // 5. Rate limiting
  const rate = await checkRateLimit(clientIp, env, isDev);
  if (!rate.allowed) {
    return reply({ ok: false, error: getMsg("uz", "rateLimited") }, 429, {
      "Retry-After": String(rate.retryAfter),
    });
  }

  // 6. Read the body under a hard byte cap, then parse.
  let body;
  try {
    const raw = await request.text();
    // `.length` counts UTF-16 units; a multi-byte body can only be larger in
    // bytes, so this never lets an oversized payload through.
    if (raw.length > MAX_CONTACT_BYTES) {
      return reply({ ok: false, error: getMsg("uz", "validationError") }, 413);
    }
    body = JSON.parse(raw);
  } catch {
    return reply({ ok: false, error: getMsg("uz", "invalidJson") }, 400);
  }

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return reply({ ok: false, error: getMsg("uz", "invalidJson") }, 400);
  }

  const lang = ["uz", "en", "ru"].includes(body.lang?.toLowerCase())
    ? body.lang.toLowerCase()
    : "uz";

  // 7. Honeypot check (anti-bot trap)
  if (body._hp || body.website || body.honeypot) {
    // Silently accept without transmitting spam
    return reply({ ok: true, message: getMsg(lang, "success") }, 200);
  }

  // 8. Turnstile verification, only when the challenge is fully configured.
  if (turnstile.enabled) {
    const turnstileToken = body["cf-turnstile-response"] || body.turnstileToken;
    const passed = await verifyTurnstile(
      turnstileToken,
      turnstile.secretKey,
      clientIp,
    );
    if (!passed) {
      return reply({ ok: false, error: getMsg(lang, "turnstileFailed") }, 400);
    }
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
    return reply({ ok: false, error: getMsg(lang, "validationError") }, 400);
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
    return reply({ ok: false, error: getMsg(lang, "serviceUnavailable") }, 500);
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
    return reply({ ok: false, error: getMsg(lang, "serviceUnavailable") }, 502);
  } catch {
    console.error("Telegram dispatch error");
    return reply({ ok: false, error: getMsg(lang, "serviceUnavailable") }, 500);
  }
}
