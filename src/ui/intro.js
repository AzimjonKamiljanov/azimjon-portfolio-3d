/**
 * The first thing a visitor reads: who this is, and the three things most
 * people came for. The scene stays usable behind it.
 */

const STORAGE_KEY = "intro_dismissed";

export function initIntro({ onProjects, onContact }) {
  const card = document.getElementById("intro-card");
  if (!card) return;

  function dismiss() {
    card.classList.add("hidden");
    try {
      sessionStorage.setItem(STORAGE_KEY, "true");
    } catch {
      // Storage can be unavailable; the card then returns on the next load.
    }
  }

  try {
    if (sessionStorage.getItem(STORAGE_KEY) === "true") {
      card.classList.add("hidden");
    }
  } catch {
    // Show the card.
  }

  const bind = (id, action) =>
    document.getElementById(id)?.addEventListener("click", (event) => {
      event.stopPropagation();
      action?.();
    });

  bind("intro-projects-btn", onProjects);
  bind("intro-contact-btn", onContact);
  bind("intro-close-btn", dismiss);
}
