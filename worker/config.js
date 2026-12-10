import { jsonResponse } from "./http.js";
import { getTurnstileConfig } from "./turnstile.js";
import { isTwinOpen } from "./twin.js";

/** Public runtime configuration the browser needs before rendering the form. */
export function handleConfig(env) {
  const turnstile = getTurnstileConfig(env);
  return jsonResponse(
    {
      ok: true,
      // A Turnstile *site* key is public by design — it ships in the markup of
      // every site that uses the widget. Serving it here instead of baking it
      // into the bundle keeps one runtime source of truth, so the widget and
      // the Worker's verification can never disagree about whether the
      // challenge is active.
      turnstile: {
        enabled: turnstile.enabled,
        siteKey: turnstile.siteKey,
      },
      // Whether the AI chat can be opened right now.
      twin: { enabled: isTwinOpen(env) },
    },
    {
      turnstile: turnstile.enabled,
      extra: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    },
  );
}
