/**
 * The page itself: text, panels, language. It runs without WebGL; the scene is
 * loaded afterwards from scene/boot.js and reports back through `sceneHooks`.
 */

import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";

import { initErrorTracking } from "./errors.js";
import {
  initSoundscape,
  playUiHover,
  toggleAudioMute,
} from "./audio/soundscape.js";
import { initHud } from "./ui/hud.js";
import { initModals } from "./ui/modals.js";
import { initCatalog } from "./ui/catalog.js";
import { initTour } from "./ui/tour.js";
import { initIntro } from "./ui/intro.js";
import { initGuide } from "./ui/guide.js";
import { initTerminal } from "./ui/terminal.js";
import { initSpotlightCards } from "./ui/effects.js";
import { initGestureSettingsPanel } from "./ui/gestureSettingsPanel.js";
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

const modals = initModals({
  onReturnToOrbit: () => engine?.goOverview(),
});

/** Opens a body's panel at once; the camera catches up behind it. */
function select(id) {
  engine?.focus(id);
  if (modals.getCurrentObject()?.id !== id) modals.openInfoModal(bodyData(id));
}

const catalog = initCatalog({ onSelectTarget: select });

const tour = initTour({
  onFocusObject: (object) => engine?.focus(object.userData.id, true),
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
  if (tour.isActive()) tour.exitTour();
  else tour.startTour();
}

let orbitSpeed = 1;
initHud(
  (speed) => {
    orbitSpeed = speed;
    engine?.setOrbitSpeed(speed);
  },
  () => {
    closeAll();
    engine?.goOverview();
  },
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
  .querySelectorAll(".header-link, .lang-btn, .close-btn, #back-button")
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
  closeAll,
  toggleTour,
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

// Subscribe first: the switcher applies the saved or ?lang= language at once.
onLanguageChange((lang) => {
  catalog.setLanguage(lang);
  tour.updateHud();
  engine?.refreshText();
});
initLanguageSwitcher();

initSpotlightCards();

initIntro({
  onProjects: () => catalog.openCatalog(),
  onContact: () => select("moon"),
});

window.__solarEngine = { focusTargetById: select, catalog, modals };

async function startScene() {
  const { bootScene } = await import("./scene/boot.js");
  engine = bootScene(sceneHooks);
  engine.setOrbitSpeed(orbitSpeed);
  const selected = modals.getCurrentObject();
  if (selected) engine.focus(selected.id);
  Object.assign(window.__solarEngine, engine, {
    resetToOverview: engine.goOverview,
  });
}

// After the next paint, so the text is on screen before three.js is fetched.
requestAnimationFrame(() =>
  setTimeout(() => {
    startScene().catch((error) => {
      console.warn("The 3D scene is off:", error);
      document.documentElement.classList.add("no-webgl");
    });
  }),
);
