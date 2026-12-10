/**
 * Cloudflare Worker for Azimjon Kamiljanov 3D Portfolio
 * Enterprise-grade security headers, CSP, Turnstile verification,
 * honeypot protection, strict origin allowlist, and hardened Telegram dispatch.
 *
 * This file only routes; each concern lives in worker/*.js.
 */

import {
  LEGACY_RESUME_PATH,
  RESUME_PATH,
  handleAsset,
  notFound,
  redirect,
} from "./worker/assets.js";
import { handleConfig } from "./worker/config.js";
import { handleContact } from "./worker/contact.js";
import { handleCspReport } from "./worker/cspReport.js";
import {
  CSP_REPORT_PATH,
  applySecurityHeaders,
  getCorsHeaders,
  getMsg,
  isAllowedOrigin,
  jsonResponse,
} from "./worker/http.js";
import { handleInternal } from "./worker/internal.js";
import { handlePresence } from "./worker/presence.js";
import { getTurnstileConfig } from "./worker/turnstile.js";
import { handleTwinChat, handleTwinSession } from "./worker/twin.js";

// workerd refuses to start when a named export is a plain value, so only
// functions and classes may be exported from this entry module.
export { cacheControlFor, isServablePath } from "./worker/assets.js";
export { AgentLink } from "./worker/agentLink.js";
export { getTurnstileConfig };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const isDev = env.ENVIRONMENT === "dev";
    const turnstileEnabled = getTurnstileConfig(env).enabled;

    if (url.hostname === "www.azimjon.dev") {
      return redirect(`https://azimjon.dev${path}${url.search}`);
    }
    if (path === LEGACY_RESUME_PATH) {
      return redirect(RESUME_PATH);
    }

    // Public runtime config
    if (path === "/api/config") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse(
          { ok: false, error: "Method Not Allowed" },
          { status: 405, turnstile: turnstileEnabled },
        );
      }
      return handleConfig(env);
    }

    if (path === "/api/presence") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse(
          { ok: false, error: "Method Not Allowed" },
          { status: 405, turnstile: turnstileEnabled },
        );
      }
      return handlePresence(env, turnstileEnabled);
    }

    if (path === "/api/twin/session") {
      return handleTwinSession(request, env, url);
    }
    if (path === "/api/twin/chat") {
      return handleTwinChat(request, env, url, ctx);
    }

    // Any refusal falls through to the same 404 as an unknown path.
    if (path.startsWith("/internal/")) {
      const response = await handleInternal(request, env, url);
      return response ?? notFound(turnstileEnabled);
    }

    if (path === CSP_REPORT_PATH) {
      return handleCspReport(request, env);
    }

    // CORS preflight for /api/contact
    if (path === "/api/contact" && request.method === "OPTIONS") {
      const origin = request.headers.get("Origin");
      if (origin && !isAllowedOrigin(origin, url.host, isDev)) {
        return jsonResponse(
          { ok: false, error: getMsg("uz", "forbiddenOrigin") },
          { status: 403, turnstile: turnstileEnabled },
        );
      }
      const headers = new Headers(getCorsHeaders(origin, url.host, isDev));
      applySecurityHeaders(headers, turnstileEnabled);
      return new Response(null, { status: 204, headers });
    }

    // Contact endpoint POST
    if (path === "/api/contact") {
      if (request.method !== "POST") {
        return jsonResponse(
          { ok: false, error: "Method Not Allowed" },
          { status: 405, turnstile: turnstileEnabled },
        );
      }
      return handleContact(request, env, url, ctx);
    }

    return handleAsset(request, env, url, turnstileEnabled);
  },
};
