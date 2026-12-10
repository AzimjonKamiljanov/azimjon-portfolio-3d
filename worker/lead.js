const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const LEAD_ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** A ULID: sorts by creation time, so the queue is naturally in order. */
export function newLeadId(now = Date.now()) {
  let time = "";
  let rest = now;
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD[rest % 32] + time;
    rest = Math.floor(rest / 32);
  }
  const random = crypto.getRandomValues(new Uint8Array(16));
  return time + Array.from(random, (byte) => CROCKFORD[byte % 32]).join("");
}

/**
 * The one shape a contact message takes once it leaves the request handler:
 * stored in the queue, sent to Telegram, and handed to the laptop. It carries
 * no IP address, user agent or Turnstile token.
 */
export function createLead({
  lang,
  name,
  kind,
  contact,
  topic,
  message,
  country,
  turnstile,
}) {
  return {
    id: newLeadId(),
    type: "contact.v1",
    receivedAt: new Date().toISOString(),
    lang,
    name,
    contact: { kind, value: contact },
    topic: topic.slice(0, 100),
    message,
    meta: {
      country: /^[A-Z][A-Z0-9]$/.test(country ?? "") ? country : null,
      turnstile,
    },
  };
}
