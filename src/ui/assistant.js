/**
 * The presence badge and the AI chat. Both appear only when the Worker says
 * they are on: presence when the owner has made it public, the chat when its
 * keys are set (it answers 503 until then). Loaded after the page is up.
 *
 * Replies are text only. Nothing here turns them into markup or actions.
 */
import {
  ApiError,
  TWIN_ACTION,
  askTwin,
  createTwinSession,
  getConfig,
  getPresence,
} from "../api/client.js";
import { matchProject, projectName } from "./worlds.js";
import { createChallenge } from "./turnstile.js";

const POLL_MS = 60_000;
const STATES = ["online", "away", "offline"];

/**
 * @param {object} o
 * @param {() => string} o.getLang
 * @param {() => object} o.getText translations.ui[lang].assistant
 * @param {(lang: string) => void} o.onLanguage subscribe to language changes
 * @param {(state: string|null) => void} o.onPresence
 * @param {() => void} o.openContact
 */
export async function initAssistant({
  getLang,
  getText,
  onLanguage,
  onPresence,
  openContact,
  openProject,
}) {
  const badge = document.getElementById("presence");
  const dock = document.getElementById("twin-dock");
  const panel = document.getElementById("twin");
  const log = document.getElementById("twin-log");
  const form = document.getElementById("twin-form");
  const input = document.getElementById("twin-input");
  const sendBtn = document.getElementById("twin-send");
  const live = document.getElementById("twin-live");
  const note = document.getElementById("twin-status");
  const challengeHost = document.getElementById("twin-turnstile");

  let presence = null;
  const messages = [];
  let session = null;
  let challenge = null;
  let busy = false;

  /* --- Presence ---------------------------------------------------------- */
  function renderPresence() {
    const text = getText();
    badge.hidden = !presence;
    if (!presence) return;
    badge.dataset.state = presence;
    badge.querySelector(".presence-state").textContent = text.states[presence];
    badge.setAttribute(
      "aria-label",
      `${text.agent}: ${text.states[presence]}. ${text.presenceNote}`,
    );
    badge.title = text.presenceNote;
  }

  async function pollPresence() {
    if (document.hidden) return;
    let state = null;
    try {
      const answer = await getPresence();
      state = STATES.includes(answer) ? answer : null;
    } catch {
      state = null; // Unknown is shown as nothing, never as a guess.
    }
    if (state !== presence) {
      presence = state;
      renderPresence();
      onPresence(presence);
    }
  }

  /* --- Chat --------------------------------------------------------------- */
  function bubble(role, text = "") {
    const el = document.createElement("div");
    el.className = `msg msg-${role}`;
    el.textContent = text;
    log.append(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function setNote(text, action) {
    note.replaceChildren();
    note.hidden = !text;
    if (!text) return;
    note.append(text);
    if (action) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "twin-note-action";
      btn.textContent = action.label;
      btn.addEventListener("click", action.run);
      note.append(" ", btn);
    }
  }

  function greet() {
    if (messages.length) return;
    log.replaceChildren();
    bubble("assistant", getText().hello);
  }

  async function ensureSession() {
    if (session) return session;
    challenge ??= await createChallenge(challengeHost, TWIN_ACTION);
    if (!challenge.active) throw new ApiError("disabled");
    const token = await challenge.token();
    try {
      ({ session } = await createTwinSession(token));
    } finally {
      challenge.reset();
    }
    return session;
  }

  async function ask(question, retried = false) {
    const text = getText();
    const reply = bubble("assistant");
    reply.classList.add("is-typing");
    try {
      await ensureSession();
      const result = await askTwin({
        session,
        messages,
        lang: getLang(),
        onText: (soFar) => {
          const stick =
            log.scrollHeight - log.scrollTop - log.clientHeight < 60;
          reply.textContent = soFar;
          if (stick) log.scrollTop = log.scrollHeight;
        },
      });
      reply.textContent = result.text;
      messages.push({ role: "assistant", content: result.text });
      live.textContent = result.text;
      const id = matchProject(question) ?? matchProject(result.text);
      if (id && openProject) {
        const action = document.createElement("button");
        action.className = "project-flight";
        action.type = "button";
        action.textContent = `${projectName(id, getLang())} ↗`;
        action.onclick = () => {
          close();
          openProject(id);
        };
        reply.append(action);
        log.scrollTop = log.scrollHeight;
      }
      if (result.degraded) {
        setNote(text.degraded, { label: text.contact, run: openContact });
      } else if (result.turnsLeft === 0) {
        setNote(text.noTurns, { label: text.contact, run: openContact });
      }
    } catch (error) {
      reply.remove();
      if (error?.code === "sessionInvalid" && !retried) {
        session = null;
        return ask(question, true);
      }
      messages.pop(); // The question was not answered; it can be asked again.
      input.value = question;
      if (error?.code === "rateLimited") {
        setNote(text.rateLimited.replace("{n}", error.retryAfter ?? 60));
      } else if (error?.code === "disabled") {
        setNote(text.unavailable, { label: text.contact, run: openContact });
      } else {
        setNote(text.failed);
      }
      live.textContent = note.textContent;
    } finally {
      reply.classList.remove("is-typing");
    }
    return undefined;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const question = input.value.trim();
    if (!question || busy) return;
    busy = true;
    sendBtn.disabled = true;
    setNote("");
    input.value = "";
    bubble("user", question);
    messages.push({ role: "user", content: question });
    await ask(question);
    busy = false;
    sendBtn.disabled = false;
    input.focus();
  });

  function open() {
    greet();
    panel.show();
    dock.setAttribute("aria-expanded", "true");
    input.focus();
  }

  function close() {
    panel.close();
    dock.setAttribute("aria-expanded", "false");
    dock.focus();
  }

  dock.addEventListener("click", () => (panel.open ? close() : open()));
  document.getElementById("twin-close").addEventListener("click", close);
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  });

  onLanguage(() => {
    renderPresence();
    greet();
  });

  /* --- Start ---------------------------------------------------------------- */
  const config = await getConfig().catch(() => null);
  dock.hidden = !config?.twin?.enabled || !config?.turnstile?.enabled;

  await pollPresence();
  setInterval(pollPresence, POLL_MS);
  document.addEventListener("visibilitychange", pollPresence);
}
