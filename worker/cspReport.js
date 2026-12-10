import {
  applySecurityHeaders,
  getClientIp,
  parseJsonObject,
  readCappedText,
} from "./http.js";
import { checkRateLimit } from "./rateLimit.js";

const MAX_REPORT_BYTES = 8192;

/** Keeps a logged value short, on one line, and free of query strings. */
function forLog(value) {
  if (typeof value !== "string") return "";
  return value
    .split(/[?#]/)[0]
    .replace(/[^\x20-\x7E]/g, "")
    .slice(0, 120);
}

/**
 * Receives the browser's Content-Security-Policy violation reports and writes
 * one log line for each. Anyone can post here, so a report is only ever
 * logged, never stored or acted on.
 */
export async function handleCspReport(request, env) {
  const headers = new Headers();
  applySecurityHeaders(headers);
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers });
  }

  const isDev = env.ENVIRONMENT === "dev";
  const { allowed } = await checkRateLimit({
    bucket: "csp",
    ip: getClientIp(request, isDev),
    max: 10,
  });
  if (allowed) {
    const text = await readCappedText(request, MAX_REPORT_BYTES);
    const report = text && parseJsonObject(text)?.["csp-report"];
    if (report && typeof report === "object") {
      console.warn(
        "CSP violation:",
        JSON.stringify({
          directive: forLog(
            report["effective-directive"] || report["violated-directive"],
          ),
          blocked: forLog(report["blocked-uri"]),
          source: forLog(report["source-file"]),
        }),
      );
    }
  }
  return new Response(null, { status: 204, headers });
}
