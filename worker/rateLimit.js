/**
 * Per-client rate limiting.
 *
 * Each endpoint passes its own binding and bucket name, so spending one
 * budget (chat) can never lock a visitor out of another (contact).
 */

const WINDOW_MS = 60 * 1000;
const MAX_TRACKED_CLIENTS = 2000;

/** Fallback counters, used per isolate when a binding is missing or throws. */
const buckets = new Map();

function isLoopback(ip) {
  return ip === "127.0.0.1" || ip === "::1" || ip === "localhost";
}

function checkInMemory(key, max) {
  const now = Date.now();
  if (buckets.size > MAX_TRACKED_CLIENTS) {
    for (const [k, data] of buckets) {
      if (now - data.firstReq > WINDOW_MS) buckets.delete(k);
    }
  }

  const record = buckets.get(key);
  if (!record || now - record.firstReq > WINDOW_MS) {
    buckets.set(key, { count: 1, firstReq: now });
    return { allowed: true };
  }
  if (record.count >= max) {
    const left = Math.ceil((WINDOW_MS - (now - record.firstReq)) / 1000);
    return { allowed: false, retryAfter: Math.max(1, left) };
  }
  record.count++;
  return { allowed: true };
}

/**
 * @param {{ binding?: { limit: Function }, bucket: string, ip: string,
 *           max: number, isDev?: boolean }} options
 * @returns {Promise<{ allowed: boolean, retryAfter?: number }>}
 */
export async function checkRateLimit({ binding, bucket, ip, max, isDev }) {
  if (isDev && isLoopback(ip)) return { allowed: true };

  if (typeof binding?.limit === "function") {
    try {
      const { success } = await binding.limit({ key: ip });
      return success ? { allowed: true } : { allowed: false, retryAfter: 60 };
    } catch {
      // Fall through to the in-memory limiter.
    }
  }
  return checkInMemory(`${bucket}:${ip}`, max);
}
