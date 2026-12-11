import { AgentLink } from "../../worker/agentLink.js";

/** In-memory stand-in for a Durable Object's synchronous KV storage. */
export class FakeStorage {
  constructor() {
    this.map = new Map();
    this.alarm = null;
    this.kv = {
      get: (key) => structuredClone(this.map.get(key)),
      put: (key, value) => void this.map.set(key, structuredClone(value)),
      delete: (key) => this.map.delete(key),
      list: ({ prefix = "" } = {}) =>
        [...this.map]
          .filter(([key]) => key.startsWith(prefix))
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([key, value]) => [key, structuredClone(value)]),
    };
  }

  async setAlarm(time) {
    this.alarm = time;
  }

  keys(prefix) {
    return this.kv.list({ prefix }).map(([key]) => key);
  }
}

/** Adds a working AGENT_LINK binding, backed by the real class, to an env. */
export function withQueue(env) {
  const storage = new FakeStorage();
  const full = { ...env };
  const object = new AgentLink({ storage }, full);
  full.AGENT_LINK = {
    idFromName: (name) => name,
    get: () => ({
      fetch: (url, init) => object.fetch(new Request(url, init)),
    }),
  };
  return { env: full, storage, object };
}

/** An AGENT_LINK binding whose object always throws. */
export const BROKEN_QUEUE = {
  idFromName: (name) => name,
  get: () => ({
    fetch: async () => {
      throw new Error("Durable Object unavailable");
    },
  }),
};

export const LINK_SECRET = "link-example-".repeat(4);
export const TWIN_SECRET = "twin-example-".repeat(4);

let counter = 0;
/** A new client address per call, to stay clear of in-memory rate limits. */
export const freshIp = () => `2001:db8::${(++counter).toString(16)}`;
