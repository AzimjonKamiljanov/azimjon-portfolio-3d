/**
 * One place that decides what a celestial body says in a given language.
 * The Sun and the planets come from projects.json (the same data the
 * catalogue uses); the Moon is the contact panel and lives with the UI text.
 */

import projects from "./projects.json";
import { translations } from "../i18n/translations.js";

const byId = new Map(projects.map((project) => [project.id, project]));

export function localizeObject(objData, lang) {
  if (!objData) return objData;

  if (objData.id === "moon") {
    const text = translations.moon[lang] || translations.moon.uz;
    return { ...objData, ...text };
  }

  const project = byId.get(objData.id);
  if (!project) return objData;

  const text = project[lang] || project.uz;
  const linkText = project.link
    ? (project.linkText?.[lang] ?? project.linkText?.uz)
    : null;
  const isSun = project.id === "sun";

  return {
    ...objData,
    badge: text.badge,
    title: text.title,
    subtitle: text.subtitle,
    content: text.content,
    tags: text.tags,
    // The Sun is the profile: its main button is a way to get in touch.
    actionUrl: isSun ? objData.actionUrl : project.link,
    actionText: isSun
      ? translations.ui[lang]?.contactBtn || translations.ui.uz.contactBtn
      : linkText,
    githubUrl: isSun ? project.link : null,
    githubText: isSun ? linkText : null,
  };
}
