/**
 * The page under the scene: skills, projects, education, contact. The same
 * function writes it into index.html (`npm run prerender`, so it is there
 * without JavaScript) and redraws it when the language changes.
 */

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (value) => String(value).replace(/[&<>"]/g, (c) => ENTITIES[c]);

const external = (href, text) =>
  `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(text)}</a>`;

const section = (id, title, body, note = "") => `
      <section class="block" id="${id}" aria-labelledby="${id}-title">
        <div class="block-head">
          <h2 id="${id}-title">${escape(title)}</h2>
          ${note ? `<p>${escape(note)}</p>` : ""}
        </div>
        <div class="block-body">${body}
        </div>
      </section>`;

/**
 * @param {object} o
 * @param {"uz"|"en"|"ru"} o.lang
 * @param {object} o.text translations.ui[lang].page
 */
export function renderProfilePage({ lang, text, profile, projects, skills }) {
  const list = projects.filter((p) => p.id !== "sun");
  const titleOf = Object.fromEntries(list.map((p) => [p.id, p[lang].title]));

  const skillGroups = skills.map(({ id, skills: entries }) => {
    const rows = Object.entries(entries).map(
      ([name, usedIn]) => `
              <div><dt>${escape(name)}</dt><dd>${usedIn.map((p) => escape(titleOf[p])).join(", ")}</dd></div>`,
    );
    return `
          <div class="skill-group">
            <h3>${escape(text.skillGroups[id])}</h3>
            <dl>${rows.join("")}
            </dl>${
              id === "security"
                ? `
            <p>${escape(text.securityNote)}</p>`
                : ""
            }
          </div>`;
  });

  const projectItems = list.map((p) => {
    const view = p[lang];
    const repo = p.link
      ? external(p.link, text.repo)
      : `<span>${escape(text.privateRepo)}</span>`;
    return `
          <article class="project">
            <h3><button type="button" class="project-open" data-target="${escape(p.id)}">${escape(view.title)}</button></h3>
            <p>${escape(view.subtitle)}</p>
            <p class="project-tags">${view.tags.map(escape).join(", ")}</p>
            <p class="project-repo">${repo}</p>
          </article>`;
  });

  const row = (name, detail) => `
            <li><strong>${escape(name)}</strong> <span>${escape(detail)}</span></li>`;
  const education = profile.education.map((e) =>
    row(e.institution, e.degree[lang]),
  );
  const languages = profile.languages.map((l) =>
    row(text.languageNames[l.name], l.cefr === "Native" ? text.native : l.cefr),
  );

  return [
    section("skills", text.skills, skillGroups.join(""), text.skillsNote),
    section(
      "projects",
      `${text.projects} (${list.length})`,
      projectItems.join(""),
    ),
    section(
      "education",
      text.education,
      `
          <ul class="facts-list">${[...education, ...languages].join("")}
          </ul>`,
    ),
    section(
      "contact",
      text.contact,
      `
          <ul class="facts-list">
            <li><strong>Telegram</strong> ${external(profile.links.telegramPersonal, "@KamiljanovAzimjon")}</li>
            <li><strong>Email</strong> <a href="mailto:azimjonkomiljonov907@gmail.com">azimjonkomiljonov907@gmail.com</a></li>
            <li><strong>GitHub</strong> ${external(profile.links.github, "AzimjonKamiljanov")}</li>
          </ul>
          <button type="button" class="cta cta-primary project-open" data-target="moon">${escape(text.writeMe)}</button>`,
    ),
    "\n      ",
  ].join("");
}
