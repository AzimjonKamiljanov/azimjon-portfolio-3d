import { LOCALE_META, localizeHtml } from "../src/i18n/seo.js";
import { applySecurityHeaders } from "./http.js";

/**
 * Paths this site actually serves. Everything else is a 404 rather than a
 * silent fall back to the home page.
 *
 * `/assets/` and `/mediapipe/` are build output with hashed or fixed names,
 * so a prefix match is right for them; the rest is a short, explicit list,
 * which is practical because the site is a single page with no routing.
 */
const SERVABLE_PREFIXES = ["/assets/", "/mediapipe/"];
const SERVABLE_PATHS = new Set([
  "/",
  "/index.html",
  "/favicon.ico",
  "/favicon.svg",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
  "/site.webmanifest",
  "/desktop_overview_clean.png",
  "/404.css",
  "/.well-known/security.txt",
]);

export const RESUME_PATH = "/assets/Azimjon_Kamiljanov_CV.pdf";
// Links to the previous file name are already out in the world.
export const LEGACY_RESUME_PATH = "/assets/Azimjon_Kamiljanov_Resume.pdf";

// Vite appends an 8-character content hash to everything it bundles. Files
// copied from public/ keep their names, so their content can change under the
// same URL and they must never be cached as immutable.
const HASHED_ASSET =
  /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(js|css|woff2?|webp|png|jpe?g|svg)$/;

export function cacheControlFor(path) {
  if (HASHED_ASSET.test(path)) return "public, max-age=31536000, immutable";
  if (
    path === "/" ||
    path === "/404.css" ||
    path.endsWith(".html") ||
    path.endsWith(".pdf")
  ) {
    return "public, max-age=0, must-revalidate";
  }
  if (
    path.startsWith("/assets/") ||
    path.startsWith("/mediapipe/") ||
    path.endsWith(".webmanifest")
  ) {
    return "public, max-age=86400, stale-while-revalidate=604800";
  }
  return null;
}

export function redirect(location) {
  const headers = new Headers({ Location: location });
  applySecurityHeaders(headers);
  return new Response(null, { status: 301, headers });
}

export function isServablePath(path) {
  if (SERVABLE_PATHS.has(path)) return true;
  return SERVABLE_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function notFound(turnstileEnabled) {
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8" });
  applySecurityHeaders(headers, turnstileEnabled);
  // Tell crawlers not to keep a soft 404 around, and do not let the edge
  // cache a miss for long.
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  headers.set("X-Robots-Tag", "noindex");
  return new Response(NOT_FOUND_HTML, { status: 404, headers });
}

// The CSP is `style-src 'self'`, which blocks style attributes, so the page
// takes its styling from a small stylesheet of its own.
const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="uz">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>404 — Sahifa topilmadi | Azimjon Kamiljanov</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/404.css">
</head>
<body>
<main>
<p class="eyebrow">Signal yo'qoldi</p>
<h1>404</h1>
<p class="text">Bu orbitada hech narsa yo'q. Siz izlagan sahifa mavjud emas yoki ko'chirilgan.</p>
<a href="/">Quyosh tizimiga qaytish</a>
</main>
</body>
</html>`;

/** Static files from the ASSETS binding, with headers and cache rules. */
export async function handleAsset(request, env, url, turnstileEnabled) {
  const path = url.pathname;

  // Static assets via the Cloudflare ASSETS binding.
  //
  // The binding is configured for single-page-application fallback, which
  // answered *any* unknown path with index.html and HTTP 200. This site has
  // no client-side router, so every one of those was a soft 404: a crawler
  // could index azimjon.dev/anything as a real, duplicate page. Unknown
  // paths are therefore rejected here before the fallback can apply.
  if (!isServablePath(path)) {
    return notFound(turnstileEnabled);
  }

  if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
    // Crawlers and link previews do not run the language switcher, so the
    // page head is rewritten here for ?lang=en and ?lang=ru.
    const lang = url.searchParams.get("lang");
    const localize =
      (path === "/" || path === "/index.html") &&
      lang !== "uz" &&
      Object.hasOwn(LOCALE_META, lang);

    let assetRequest = request;
    if (localize) {
      // The asset's validator describes the Uzbek page, not the rewritten one.
      const headers = new Headers(request.headers);
      headers.delete("If-None-Match");
      headers.delete("If-Modified-Since");
      assetRequest = new Request(request, { headers });
    }

    const assetRes = await env.ASSETS.fetch(assetRequest);

    // The SPA fallback answers a missing file with index.html and HTTP 200.
    const isFile = SERVABLE_PREFIXES.some((p) => path.startsWith(p));
    const type = assetRes.headers.get("Content-Type") || "";
    if (isFile && !path.endsWith(".html") && type.includes("text/html")) {
      return notFound(turnstileEnabled);
    }

    const newHeaders = new Headers(assetRes.headers);
    applySecurityHeaders(newHeaders, turnstileEnabled);

    const cacheControl = cacheControlFor(path);
    if (cacheControl && assetRes.status < 400) {
      newHeaders.set("Cache-Control", cacheControl);
    }

    if (localize && assetRes.status === 200 && request.method === "GET") {
      newHeaders.delete("ETag");
      newHeaders.delete("Content-Length");
      return new Response(localizeHtml(await assetRes.text(), lang), {
        status: 200,
        headers: newHeaders,
      });
    }

    if (
      request.method === "HEAD" ||
      assetRes.status === 304 ||
      assetRes.status === 204 ||
      assetRes.status === 205
    ) {
      return new Response(null, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers: newHeaders,
      });
    }

    return new Response(assetRes.body, {
      status: assetRes.status,
      statusText: assetRes.statusText,
      headers: newHeaders,
    });
  }

  // No ASSETS binding (plain `wrangler dev` against the Worker alone).
}
