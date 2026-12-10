import { fromBase64Url, sign, toBase64Url, verify } from "./crypto.js";
import { parseJsonObject } from "./http.js";
import { newLeadId } from "./lead.js";

/**
 * A chat session is a short-lived signed token, so that one solved Turnstile
 * challenge covers one conversation and nothing has to be stored. It is tied
 * to the address it was issued to; turns are counted in the Durable Object.
 */

export const SESSION_SECONDS = 1800;

const signed = (payload) => `twin-session.v1.${payload}`;

/** An address as an opaque tag: not reversible without the secret. */
async function clientTag(secret, ip) {
  return (await sign(secret, `twin-client.v1.${ip}`)).slice(0, 22);
}

export async function mintSession(secret, ip) {
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        sid: newLeadId(),
        exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
        client: await clientTag(secret, ip),
      }),
    ),
  );
  return `${payload}.${await sign(secret, signed(payload))}`;
}

/** The session's contents if the token is genuine, current and from `ip`. */
export async function readSession(secret, token, ip) {
  if (typeof token !== "string" || token.length > 512) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  if (!(await verify(secret, signed(payload), signature))) return null;

  const bytes = fromBase64Url(payload);
  const session = bytes && parseJsonObject(new TextDecoder().decode(bytes));
  if (!session || !(session.exp > Date.now() / 1000)) return null;
  return session.client === (await clientTag(secret, ip)) ? session : null;
}
