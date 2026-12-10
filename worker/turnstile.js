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

export async function verifyTurnstile(token, secretKey, clientIp) {
  if (!token || !secretKey) return false;
  try {
    const formData = new URLSearchParams();
    formData.append("secret", secretKey);
    formData.append("response", token);
    if (clientIp) formData.append("remoteip", clientIp);

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      },
    );
    const data = await res.json();
    return !!data.success;
  } catch (_) {
    return false;
  }
}
