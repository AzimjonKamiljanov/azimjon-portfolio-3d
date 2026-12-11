const SEND_TIMEOUT_MS = 8000;
const MAX_MESSAGE_CHARS = 2000;

const KIND_LABELS = {
  tg: "Telegram (@username)",
  email: "Email Manzil",
  phone: "Telefon Raqam",
};

export function hasTelegram(env) {
  return Boolean(env?.TELEGRAM_BOT_TOKEN && env?.TELEGRAM_CHAT_ID);
}

// Strict HTML escaping for Telegram messages
function escapeTg(str) {
  if (typeof str !== "string") return "";
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buttonsFor({ kind, value }) {
  const rows = [];
  if (kind === "tg") {
    const uname = value.replace(/^@/, "").trim();
    if (/^[a-zA-Z0-9_]{3,32}$/.test(uname)) {
      rows.push([
        { text: "Telegramda Bog'lanish", url: `https://t.me/${uname}` },
        {
          text: "⚡ Javob Qaytarish (Bot)",
          callback_data: `reply_lead_tg_${uname.slice(0, 35)}`,
        },
      ]);
    }
  } else if (kind === "email") {
    const email = value.trim();
    rows.push([
      {
        text: "📧 Gmail orqali yozish",
        url: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent("Azimjon Kamiljanovdan javob")}`,
      },
      {
        text: "⚡ Javob Qaytarish (Bot)",
        callback_data: `reply_lead_email_${email.replace(/[^a-zA-Z0-9@._-]/g, "").slice(0, 35)}`,
      },
    ]);
  } else {
    const phone = value.replace(/[^+\d]/g, "");
    if (phone.length >= 7) {
      rows.push([
        {
          text: "📞 Javob Qaytarish (Bot)",
          callback_data: `reply_lead_phone_${phone.slice(0, 35)}`,
        },
      ]);
    }
  }
  rows.push([
    {
      text: "📞 Favqulodda Qo'ng'iroq (@CyberAgentNexus)",
      url: "https://t.me/CyberAgentNexus",
    },
  ]);
  return rows;
}

/** The Telegram text for a lead, guaranteed to fit in one 4096-char message. */
export function formatLead(lead) {
  const date = lead.receivedAt.replace("T", " ").slice(0, 19);
  const message =
    lead.message.length > MAX_MESSAGE_CHARS
      ? `${lead.message.slice(0, MAX_MESSAGE_CHARS)}... [truncated]`
      : lead.message;

  const lines = [
    "🌌 <b>YANGI MUROJAAT (3D Portfolio Moon Terminal)</b>",
    "",
    `👤 <b>F.I.SH / Ismi:</b> ${escapeTg(lead.name)}`,
    `📡 <b>Aloqa Turi:</b> ${escapeTg(KIND_LABELS[lead.contact.kind])}`,
    `📱 <b>Aloqa Manzili:</b> ${escapeTg(lead.contact.value)}`,
  ];
  if (lead.topic) lines.push(`🎯 <b>Mavzu:</b> ${escapeTg(lead.topic)}`);
  lines.push(
    `📝 <b>Xabar Matni:</b>\n${escapeTg(message)}`,
    "",
    `⏱ <b>Vaqt:</b> ${date} UTC`,
    `🌐 <b>Til:</b> ${escapeTg(lead.lang.toUpperCase())}`,
    `🔖 <b>Ref:</b> <code>${escapeTg(lead.id)}</code>`,
  );
  return lines.join("\n");
}

/** Sends one lead to the owner. Resolves to whether Telegram accepted it. */
export async function sendLead(env, lead) {
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text: formatLead(lead),
          parse_mode: "HTML",
          reply_markup: { inline_keyboard: buttonsFor(lead.contact) },
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      },
    );
    const data = await res.json();
    if (res.ok && data.ok) return true;
    console.error("Telegram API error status:", res.status);
  } catch {
    // The error text can contain the request URL, and so the bot token.
    console.error("Telegram dispatch error");
  }
  return false;
}
