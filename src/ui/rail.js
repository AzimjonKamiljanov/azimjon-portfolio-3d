/** The projects strung on one orbit line, in order from the Sun. */
import projects from "../data/projects.json";
import { getLanguage } from "../i18n/i18n.js";

const list = projects.filter((p) => p.id !== "sun");

function span(className, text = "") {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
}

export function initRail({ onSelect }) {
  const ol = document.createElement("ol");
  document.getElementById("nav-container")?.append(ol);
  let current = null;

  function mark() {
    for (const btn of ol.querySelectorAll(".nav-btn")) {
      const on = btn.dataset.target === current;
      if (on) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    }
  }

  function render() {
    const lang = getLanguage();
    ol.replaceChildren(
      ...list.map((p) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "nav-btn rail-item";
        btn.dataset.target = p.id;
        btn.addEventListener("click", () => onSelect(p.id));
        btn.append(
          span(`planet-orb orb-${p.id.toLowerCase()}`),
          span("rail-title", p[lang].title),
          // "3rd planet • Voice AI agent": the line already shows the place.
          span("rail-kind", p[lang].badge.split("•").pop().trim()),
        );
        const li = document.createElement("li");
        li.append(btn);
        return li;
      }),
    );
    mark();
  }

  return {
    render,
    setCurrent(id) {
      current = id;
      mark();
    },
  };
}
