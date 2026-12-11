/** The opening text's two buttons. The text itself is plain HTML. */
export function initIntro({ onProjects, onContact }) {
  const bind = (id, action) =>
    document.getElementById(id)?.addEventListener("click", (event) => {
      event.stopPropagation();
      action();
    });

  bind("intro-projects-btn", onProjects);
  bind("intro-contact-btn", onContact);
}
