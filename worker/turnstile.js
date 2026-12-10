/** Action the twin's Turnstile widget must be rendered with. */
export const TWIN_TURNSTILE_ACTION = "twin";

/**
 * Turnstile is live only when BOTH halves are present: the public site key the
 * browser needs to render the widget, and the secret the Worker needs to
 * verify the token. Half a configuration previously meant every submission was
 * rejected, so the two are now checked together and reported as one state.
 */
export function getTurnstileConfig(env) {
  const siteKey =
    typeof env?.TURNSTILE_SITE_KEY === "string"
      ? env.TURNSTILE_SITE_KEY.trim()
      : "";
  const secretKey =
    typeof env?.TURNSTILE_SECRET_KEY === "string"
      ? env.TURNSTILE_SECRET_KEY.trim()
      : "";

  if (siteKey && secretKey) {
    return { enabled: true, siteKey, secretKey };
  }

  if (siteKey || secretKey) {
    console.error(
      "Turnstile is half-configured: " +
        `${siteKey ? "TURNSTILE_SITE_KEY" : "TURNSTILE_SECRET_KEY"} is set but ` +
        `${siteKey ? "TURNSTILE_SECRET_KEY" : "TURNSTILE_SITE_KEY"} is missing. ` +
        "The challenge stays disabled; honeypot and rate limiting still apply.",
    );
  }

  return { enabled: false, siteKey: null, secretKey: null };
}

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SITEVERIFY_TIMEOUT_MS = 5000;

/**
 * Verifies a token and, beyond `success`, what it was issued for. A token
 * solved on another site, or for another form on this one, is not accepted.
 *
 * @param {{ token: unknown, secretKey: string|null, clientIp?: string,
 *           hostnames: string[], acceptsAction: (action: string) => boolean,
 *           isDev?: boolean }} options
 */
export async function verifyTurnstile({
  token,
  secretKey,
  clientIp,
  hostnames,
  acceptsAction,
  isDev = false,
}) {
  // Cloudflare documents 2048 characters as the longest token it issues.
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  if (!secretKey) return false;
  try {
    const form = new URLSearchParams();
    form.append("secret", secretKey);
    form.append("response", token);
    if (clientIp) form.append("remoteip", clientIp);

    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });
    const data = await res.json();
    if (data.success !== true) return false;

    // Cloudflare's dummy test keys report a placeholder hostname and action.
    if (isDev) return true;
    if (data.hostname && !hostnames.includes(data.hostname)) return false;
    return acceptsAction(data.action || "");
  } catch {
    return false;
  }
}
