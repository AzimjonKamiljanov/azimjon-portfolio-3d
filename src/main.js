/**
 * The page itself: text, panels, language. It runs without WebGL; the scene is
 * loaded afterwards from scene/boot.js and reports back through `sceneHooks`.
 */

import "@fontsource-variable/onest/wght.css";
import "@fontsource-variable/unbounded/wght.css";

import { initErrorTracking } from "./errors.js";
import {
  initSoundscape,
  playUiHover,
  playFlight,
  toggleAudioMute,
} from "./audio/soundscape.js";
import { initHud } from "./ui/hud.js";
import { initModals } from "./ui/modals.js";
import { initCatalog } from "./ui/catalog.js";
import { initTour } from "./ui/tour.js";
import { initIntro } from "./ui/intro.js";
import { initRail } from "./ui/rail.js";
import { renderProfilePage } from "./ui/profilePage.js";
import { initGuide } from "./ui/guide.js";
import { initTerminal } from "./ui/terminal.js";
import { initSpotlightCards } from "./ui/effects.js";
import { initGestureSettingsPanel } from "./ui/gestureSettingsPanel.js";
import profile from "./data/profile.json";
import projects from "./data/projects.json";
import skills from "./data/skills.json";
import { bodyData, localizeObject } from "./data/content.js";
import {
  initLanguageSwitcher,
  getLanguage,
  getTranslations,
  onLanguageChange,
} from "./i18n/i18n.js";

initErrorTracking();

/** The running scene, or null until it has loaded (or for good, without WebGL). */
let engine = null;

initTerminal();

/**
 * What fills the window, as `data-view` on <html>:
 *   hero    the opening text over Earth; the page scrolls
 *   system  the Solar System alone
 *   focus   one body with its panel open
 * `home` is where closing a panel leads back to.
 */
const root = document.documentElement;
let home = "hero";
let heroScroll = 0;

function setView(view) {
  const from = root.dataset.view;
  if (from === view) return;
  if (from === "hero") heroScroll = window.scrollY;
  root.dataset.view = view;
  window.scrollTo({
    top: view === "hero" ? heroScroll : 0,
    behavior: "instant",
  });
}

function goHome() {
  setView(home);
  if (home === "hero") engine?.goHero();
  else engine?.goOverview();
}

function goHero() {
  if (staticPage) {
    const url = new URL(location.href);
    url.searchParams.delete("view");
    url.hash = "";
    location.assign(url.href);
    return;
  }
  root.classList.remove("reading");
  heroScroll = 0;
  closeAll();
  home = "hero";
  goHome();
  window.scrollTo({ top: 0, behavior: "instant" });
}

function goOverview() {
  root.classList.remove("reading");
  closeAll();
  home = "system";
  goHome();
}

const clockEl = document.getElementById("local-time");
const clockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tashkent",
  hour: "2-digit",
  minute: "2-digit",
});
function showTime() {
  clockEl.textContent = `${clockFormat.format(Date.now())} UTC+5`;
}
showTime();
setInterval(showTime, 15000);
document.getElementById("explore").onclick = goOverview;
document.getElementById("orbit-home").onclick = goHero;
document.getElementById("orbit-tour").onclick = toggleTour;
document.getElementById("reader").onclick = () => {
  root.classList.add("reading");
  pageEl.tabIndex = -1;
  pageEl.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "instant" });
};
document.getElementById("reader-back").onclick = goHero;
document.getElementById("reader-contact").onclick = () => select("moon");
const scale = document.getElementById("scale-switch");
scale.onclick = () => {
  if (!engine) return;
  if (root.dataset.view === "hero") goOverview();
  window.__toggleTrueScale();
  scale.setAttribute("aria-pressed", String(window.__isTrueScale));
};
const daylight = document.getElementById("daylight");
daylight.onclick = () => {
  if (!engine) return;
  const value = daylight.getAttribute("aria-pressed") !== "true";
  daylight.setAttribute("aria-pressed", String(value));
  engine.setDaylight(value);
  goHero();
};
const quality = document.getElementById("quality-switch");
let qualityIndex = 0;
const modes = ["Auto", "Ultra", "High", "Balanced", "Mobile", "Lite"];
quality.onclick = () => {
  qualityIndex = (qualityIndex + 1) % modes.length;
  engine?.setQuality(qualityIndex);
  orbitLabels(getLanguage());
};
function orbitLabels(lang) {
  const [place, explore, reader, homeLabel, tourLabel, sizes, graphics] = {
    uz: [
      "Toshkent",
      "Quyosh tizimi",
      "Qisqa profil",
      "Bosh sahifa",
      "Avtosayohat",
      "Sayyoralar nisbati",
      "Grafika",
    ],
    en: [
      "Tashkent",
      "Solar system",
      "Quick profile",
      "Home",
      "Guided tour",
      "Relative sizes",
      "Graphics",
    ],
    ru: [
      "Ташкент",
      "Солнечная система",
      "Профиль",
      "В начало",
      "Экскурсия",
      "Размеры планет",
      "Графика",
    ],
  }[lang];
  for (const [sel, label] of Object.entries({
    "#daylight": {
      uz: "Hozirgi kun va tun",
      en: "Daylight now",
      ru: "День и ночь сейчас",
    }[lang],
    "#orbit-place": place,
    "#explore span": explore,
    "#reader span": reader,
    "#orbit-home": homeLabel,
    "#orbit-tour": tourLabel,
    "#scale-switch": sizes,
    "#quality-switch": `${graphics} · ${modes[qualityIndex]}`,
  }))
    document.querySelector(sel).textContent = label;
}
const rail = initRail({ onSelect: select });

const modals = initModals({
  onOpen: (id) => {
    setView("focus");
    rail.setCurrent(id);
  },
  onReturnToOrbit: () => {
    rail.setCurrent(null);
    goHome();
  },
});

/** Opens a body's panel at once; the camera catches up behind it. */
function select(id) {
  playFlight(projects.findIndex((p) => p.id === id));
  engine?.focus(id);
  if (modals.getCurrentObject()?.id !== id) modals.openInfoModal(bodyData(id));
}

const catalog = initCatalog({ onSelectTarget: select });

const tour = initTour({
  onFocusObject: (object) => {
    playFlight(projects.findIndex((p) => p.id === object.userData.id));
    engine?.focus(object.userData.id, true);
  },
  onShowDetails: (object) => modals.openInfoModal(object.userData),
  getObjectById: (id) => ({ userData: bodyData(id) }),
  getTranslations: () => getTranslations(),
});

const guide = initGuide();
initGestureSettingsPanel();
initSoundscape();

function closeAll() {
  if (tour.isActive()) tour.exitTour();
  modals.closeInfoModal();
  catalog.closeCatalog();
}

function toggleTour() {
  if (tour.isActive()) {
    tour.exitTour();
    return;
  }
  root.classList.remove("reading");
  closeAll();
  home = "system";
  setView("system");
  tour.startTour();
}

let orbitSpeed = 1;
initHud(
  (speed) => {
    orbitSpeed = speed;
    engine?.setOrbitSpeed(speed);
  },
  goOverview,
  () => {
    const muted = toggleAudioMute();
    const audioText = document.getElementById("audio-toggle-text");
    const audioBtn = document.getElementById("audio-toggle-btn");
    const uiTexts = getTranslations().ui;
    if (audioText)
      audioText.innerText = muted ? uiTexts.audioOff : uiTexts.audioOn;
    if (audioBtn) audioBtn.classList.toggle("audio-muted", muted);
  },
  () => {
    closeAll();
    catalog.openCatalog();
  },
  toggleTour,
);

document
  .querySelectorAll(".bar-link, .menu-item, .lang-btn, .close-btn")
  .forEach((el) => {
    el.addEventListener("mouseenter", () => playUiHover());
  });

/** Panels from front to back. The gestures "back" and "scroll" share it. */
const layers = [
  {
    isOpen: () => guide.isVisible(),
    close: () => guide.hideGuide(),
    scroller: "guide-modal-container",
  },
  {
    isOpen: () => catalog.isOpen(),
    close: () => catalog.closeCatalog(),
    scroller: "catalog-modal",
  },
  {
    isOpen: () => modals.isOpen(),
    close: () => modals.closeInfoModal(),
    scroller: "info-panel",
  },
  { isOpen: () => tour.isActive(), close: () => tour.exitTour() },
];

/** What the scene may ask of the page. */
const sceneHooks = {
  select,
  overview: goOverview,
  /** A hand or finger has started steering: the opening view lets go. */
  explore: () => {
    if (root.dataset.view === "hero") goOverview();
  },
  toggleTour,
  cityName: () => getTranslations().ui.page.city,
  titleOf: (id) => localizeObject({ id }, getLanguage()).title,
  toggleCatalog: () => {
    if (catalog.isOpen()) catalog.closeCatalog();
    else catalog.openCatalog();
  },
  // The camera has reached a body picked in the scene itself. During the tour
  // the visitor opens the details when they want them.
  arrived: (id) => {
    if (!tour.isActive() && modals.getCurrentObject()?.id !== id) {
      modals.openInfoModal(bodyData(id));
    }
  },
  /** Closes the front panel; false when there was none. */
  back: () => {
    const top = layers.find((layer) => layer.isOpen());
    top?.close();
    return Boolean(top);
  },
  scrollContainer: () => {
    for (const { isOpen, scroller } of layers) {
      const el = scroller && isOpen() && document.getElementById(scroller);
      if (el && el.scrollHeight > el.clientHeight + 4) return el;
    }
    return null;
  },
};

const pageEl = document.getElementById("accessible-fallback");

function renderPage(lang) {
  const { ui } = getTranslations(lang);
  document.getElementById("reader-role").textContent = ui.intro.role;
  document.getElementById("reader-contact").textContent = ui.intro.contact;
  // Built from this repository's own data files, escaped in profilePage.js.
  pageEl.innerHTML = renderProfilePage({
    lang,
    text: ui.page,
    profile,
    projects,
    skills,
  });
  // What screen readers should say for the controls that are only pictures.
  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = ui.page[el.dataset.i18n];
  }
  for (const el of document.querySelectorAll("[data-i18n-assistant]")) {
    el.textContent = ui.assistant[el.dataset.i18nAssistant];
  }
  for (const el of document.querySelectorAll(
    "[data-i18n-assistant-placeholder]",
  )) {
    el.placeholder = ui.assistant[el.dataset.i18nAssistantPlaceholder];
  }
  for (const el of document.querySelectorAll("[data-i18n-assistant-label]")) {
    el.setAttribute("aria-label", ui.assistant[el.dataset.i18nAssistantLabel]);
  }
  for (const el of document.querySelectorAll("[data-i18n-label]")) {
    el.setAttribute("aria-label", ui.page[el.dataset.i18nLabel]);
  }
}

pageEl.addEventListener("click", (e) => {
  const button = e.target.closest(".project-open");
  if (button) select(button.dataset.target);
});

// Motion that nobody started can be stopped (WCAG 2.2.2).
let still = false;
const motionBtn = document.getElementById("motion-toggle-btn");

function updateMotionButton() {
  const { page } = getTranslations().ui;
  document.getElementById("motion-toggle-text").textContent = still
    ? page.playMotion
    : page.pauseMotion;
}

motionBtn.addEventListener("click", () => {
  still = !still;
  engine?.setStill(still);
  updateMotionButton();
});

document.getElementById("home-link").addEventListener("click", (e) => {
  e.preventDefault();
  goHero();
});
document.getElementById("home-btn").addEventListener("click", goHero);
// Hand control steers the whole system, so it starts from there.
document.getElementById("gesture-toggle-btn").addEventListener("click", () => {
  if (root.dataset.view === "hero") goOverview();
});

// Escape closes the front panel (each has its own handler), and with nothing
// open leads back to the start. Capture runs before those handlers close it.
let nothingOpen = true;
const menuBtn = document.getElementById("telemetry-island-toggle");
window.addEventListener(
  "keydown",
  () => {
    nothingOpen =
      !layers.some((layer) => layer.isOpen()) &&
      menuBtn.getAttribute("aria-expanded") !== "true" &&
      !document.body.classList.contains("cinematic-active") &&
      !document.querySelector("dialog[open]");
  },
  { capture: true },
);
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && nothingOpen && root.dataset.view === "system") {
    goHero();
  }
});

// Subscribe first: the switcher applies the saved or ?lang= language at once.
onLanguageChange((lang) => {
  catalog.setLanguage(lang);
  tour.updateHud();
  rail.render();
  orbitLabels(lang);
  renderPage(lang);
  updateMotionButton();
  engine?.refreshText();
});
initLanguageSwitcher();

initSpotlightCards();

initIntro({
  onProjects: () => catalog.openCatalog(),
  onContact: () => select("moon"),
});

window.__solarEngine = { focusTargetById: select, catalog, modals };

document
  .getElementById("system-contact")
  .addEventListener("click", () => select("moon"));

// The site opens over Tashkent. #system is a shortcut to the planets. A link into the text, and a browser without
// scripts or WebGL, still get the opening page.
const staticPage =
  new URLSearchParams(location.search).get("view") === "profile";
if (staticPage) {
  root.classList.add("reading", "no-webgl");
  document.getElementById("reader-back").onclick = goHero;
} else if (window.location.hash === "#system") {
  home = "system";
  setView("system");
}

async function startScene() {
  const { bootScene } = await import("./scene/boot.js");
  const startedInOverview = home === "system";
  engine = await bootScene(sceneHooks, { overview: startedInOverview });
  engine.setOrbitSpeed(orbitSpeed);
  if (qualityIndex) engine.setQuality(qualityIndex);
  engine.setStill(still);
  if (presenceState) engine.setBeacon(PRESENCE_COLORS[presenceState]);
  // The visitor may have moved on while it was loading.
  const selected = modals.getCurrentObject();
  if (selected) engine.focus(selected.id);
  else if (home === "system" && !startedInOverview) engine.goOverview();
  else if (home === "hero" && startedInOverview) engine.goHero(true);
  Object.assign(window.__solarEngine, engine, {
    resetToOverview: engine.goOverview,
  });
}

// Presence and the AI chat ask the Worker whether they are on, when idle.
const PRESENCE_COLORS = { online: 0x65ea92, away: 0xffbd47, offline: 0x8b95a3 };
let presenceState = null;
(window.requestIdleCallback || ((fn) => setTimeout(fn, 1500)))(() => {
  import("./ui/assistant.js")
    .then(({ initAssistant }) =>
      initAssistant({
        getLang: getLanguage,
        getText: () => getTranslations().ui.assistant,
        onLanguage: onLanguageChange,
        onPresence: (state) => {
          presenceState = state;
          engine?.setBeacon(PRESENCE_COLORS[state]);
        },
        openContact: () => select("moon"),
        openProject: select,
      }),
    )
    .catch((error) => console.warn("Presence and chat are off:", error));
});

// After the next paint, so the text is on screen before three.js is fetched.
if (!staticPage)
  requestAnimationFrame(() =>
    setTimeout(() => {
      startScene().catch((error) => {
        console.warn("The 3D scene is off:", error);
        root.classList.add("no-webgl");
        home = "hero";
        setView("hero");
      });
    }),
  );
