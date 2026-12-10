/** Shared HTTP plumbing: security headers, origin rules, responses, input. */

export const CSP_REPORT_PATH = "/api/csp-report";

const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

// Cloudflare Web Analytics injects its beacon from this origin. The policy
// did not name it, so the script was blocked on every page load and the
// account collected nothing at all while reporting a CSP violation in the
// console. It is privacy-preserving (no cookies, no cross-site identifiers),
// which is why it is allowed rather than removed.
const CF_ANALYTICS_ORIGIN = "https://static.cloudflareinsights.com";

const STATIC_SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(self), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

/**
 * Turnstile needs a cross-origin script and iframe. Those origins are added to
 * the policy only while the challenge is actually configured, so a deployment
 * without Turnstile keeps a self-only policy and no external script origin.
 */
function buildCsp(turnstileEnabled) {
  // The analytics beacon loads from one origin and reports to it, so it needs
  // both script-src and connect-src. Nothing else is relaxed.
  const scriptSrc = ["'self'", "'wasm-unsafe-eval'", CF_ANALYTICS_ORIGIN];
  const frameSrc = ["'self'"];
  const connectSrc = ["'self'", CF_ANALYTICS_ORIGIN];

  if (turnstileEnabled) {
    scriptSrc.push(TURNSTILE_ORIGIN);
    frameSrc.push(TURNSTILE_ORIGIN);
    connectSrc.push(TURNSTILE_ORIGIN);
  }

  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    `connect-src ${connectSrc.join(" ")}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    `frame-src ${frameSrc.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
    `report-uri ${CSP_REPORT_PATH}`,
  ].join("; ");
}

const CSP_WITHOUT_TURNSTILE = buildCsp(false);
const CSP_WITH_TURNSTILE = buildCsp(true);

export function applySecurityHeaders(headers, turnstileEnabled = false) {
  for (const [key, value] of Object.entries(STATIC_SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  headers.set(
    "Content-Security-Policy",
    turnstileEnabled ? CSP_WITH_TURNSTILE : CSP_WITHOUT_TURNSTILE,
  );
}

const PRODUCTION_ALLOWED_ORIGINS = new Set([
  "https://azimjon.dev",
  "https://www.azimjon.dev",
]);

const DEV_ALLOWED_ORIGINS = new Set([
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
]);

export function isAllowedOrigin(origin, host, isDev) {
  if (!origin) return true; // Same-origin direct request
  if (PRODUCTION_ALLOWED_ORIGINS.has(origin)) return true;
  if (isDev && DEV_ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (!isDev && parsed.protocol !== "https:") return false;
    if (host && parsed.host === host) return true;
    if (
      (parsed.hostname === "azimjon.dev" ||
        parsed.hostname === "www.azimjon.dev") &&
      (parsed.port === "" || parsed.port === "443")
    )
      return true;
  } catch {
    // A malformed Origin header is simply not an allowed origin.
  }
  return false;
}

export function getCorsHeaders(origin, host, isDev) {
  const headers = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Requested-With",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (origin && isAllowedOrigin(origin, host, isDev)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

// Strip non-printable ASCII control characters
export function sanitizeInput(str) {
  if (typeof str !== "string") return "";
  // Allow tabs (9), newlines (10), carriage returns (13); strip every other
  // C0 control character plus DEL. Matching control characters is the entire
  // purpose of this expression, hence the targeted rule suppression.
  // eslint-disable-next-line no-control-regex
  return str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
}

const LOCALIZED_MESSAGES = {
  uz: {
    forbiddenOrigin: "Taqiqlangan manba (Forbidden origin).",
    rateLimited: "Juda koʻp soʻrov yuborildi. Iltimos, bir oz kuting.",
    invalidJson: "Yaroqsiz JSON formati.",
    validationError: "Barcha maydonlarni toʻgʻri toʻldiring.",
    turnstileFailed: "Xavfsizlik tekshiruvidan oʻtib boʻlmadi.",
    serviceUnavailable: "Xizmatda vaqtinchalik nosozlik yuz berdi.",
    success: "Xabar muvaffaqiyatli yuborildi.",
  },
  en: {
    forbiddenOrigin: "Forbidden origin.",
    rateLimited: "Too many requests. Please wait a moment.",
    invalidJson: "Invalid JSON payload.",
    validationError: "Please fill in all fields correctly.",
    turnstileFailed: "Security challenge verification failed.",
    serviceUnavailable: "Service temporarily unavailable.",
    success: "Message sent successfully.",
  },
  ru: {
    forbiddenOrigin: "Запрещенный источник (Forbidden origin).",
    rateLimited: "Слишком много запросов. Пожалуйста, подождите немного.",
    invalidJson: "Неверный формат JSON.",
    validationError: "Пожалуйста, заполните все поля корректно.",
    turnstileFailed: "Проверка безопасности не пройдена.",
    serviceUnavailable: "Служба временно недоступна.",
    success: "Сообщение успешно отправлено.",
  },
};

export function getMsg(lang, key) {
  const l = LOCALIZED_MESSAGES[lang] || LOCALIZED_MESSAGES.uz;
  return l[key] || LOCALIZED_MESSAGES.uz[key];
}

/**
 * Single exit point for every JSON response the Worker produces.
 *
 * Previously each branch rebuilt its own `Headers`, called
 * `applySecurityHeaders` and stringified its own body — seventeen copies of
 * the same four lines, which is how the Turnstile CSP entries would have been
 * missed on at least one path. One helper means one place to get it right.
 */
export function jsonResponse(
  payload,
  { status = 200, cors, turnstile, extra } = {},
) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cors) {
    for (const [key, value] of Object.entries(cors)) headers.set(key, value);
  } else {
    headers.set("Vary", "Origin");
  }
  if (extra) {
    for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  }
  applySecurityHeaders(headers, Boolean(turnstile));
  return new Response(JSON.stringify(payload), { status, headers });
}

/** The visitor's address. `x-forwarded-for` is client-controlled: never used. */
export function getClientIp(request, isDev) {
  return (
    request.headers.get("cf-connecting-ip") || (isDev ? "127.0.0.1" : "0.0.0.0")
  );
}

export function isJsonRequest(request) {
  const type = request.headers.get("content-type") || "";
  return type.toLowerCase().includes("application/json");
}

/** True when the request already admits to being larger than `maxBytes`. */
export function declaresOversize(request, maxBytes) {
  const length = Number.parseInt(
    request.headers.get("content-length") || "0",
    10,
  );
  return Number.isFinite(length) && length > maxBytes;
}

/**
 * Reads a body of at most `maxBytes` bytes, or returns null if it is larger.
 *
 * Content-Length is optional (chunked transfer) and only a claim, so the cap
 * is enforced on the bytes as they arrive and the rest is never buffered.
 */
export async function readCappedText(request, maxBytes) {
  if (declaresOversize(request, maxBytes)) return null;
  if (!request.body) return "";

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Parses text into a plain JSON object, or returns null. */
export function parseJsonObject(text) {
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

/** The visitor's language, defaulting to Uzbek for anything unexpected. */
export function parseLang(value) {
  const lang = typeof value === "string" ? value.toLowerCase() : "";
  return lang === "en" || lang === "ru" ? lang : "uz";
}
