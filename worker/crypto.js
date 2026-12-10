const encoder = new TextEncoder();

export function toBase64Url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Decodes base64url, or returns null for anything that is not base64url. */
export function fromBase64Url(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

function importKey(secret, usage) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

/** HMAC-SHA256 of `message`, base64url-encoded. */
export async function sign(secret, message) {
  const key = await importKey(secret, "sign");
  return toBase64Url(
    await crypto.subtle.sign("HMAC", key, encoder.encode(message)),
  );
}

/** Checks a signature made by `sign`, in constant time. */
export async function verify(secret, message, signature) {
  const bytes = typeof signature === "string" ? fromBase64Url(signature) : null;
  if (!bytes) return false;
  const key = await importKey(secret, "verify");
  return crypto.subtle.verify("HMAC", key, bytes, encoder.encode(message));
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
