/**
 * Per-language page metadata, shared by the Worker (crawlers and link
 * previews read the served HTML) and the browser (language switching).
 * The Uzbek values are the ones index.html already contains.
 */

export const SITE_URL = "https://azimjon.dev/";

export const LOCALE_META = {
  uz: {
    ogLocale: "uz_UZ",
    title: "Azimjon Kamiljanov — AI va full-stack dasturchi (talaba)",
    description:
      "Azimjon Kamiljanov — Toshkentlik talaba dasturchi (PDP University, School 21). Python va JavaScript loyihalari 3D Quyosh tizimi ko'rinishida.",
  },
  en: {
    ogLocale: "en_US",
    title: "Azimjon Kamiljanov — AI & full-stack developer (student)",
    description:
      "Azimjon Kamiljanov — student developer in Tashkent (PDP University, School 21). Python and JavaScript projects, shown as a 3D Solar System.",
  },
  ru: {
    ogLocale: "ru_RU",
    title: "Азимжон Камилжанов — AI и full-stack разработчик (студент)",
    description:
      "Азимжон Камилжанов — студент-разработчик из Ташкента (PDP University, School 21). Проекты на Python и JavaScript в виде 3D Солнечной системы.",
  },
};

export function pageUrl(lang) {
  return lang === "uz" ? SITE_URL : `${SITE_URL}?lang=${lang}`;
}

/** Meta tags that differ per language, as [attribute, name, field]. */
export const META_FIELDS = [
  ["name", "description", "description"],
  ["property", "og:title", "title"],
  ["property", "og:description", "description"],
  ["property", "og:url", "url"],
  ["property", "og:locale", "ogLocale"],
  ["name", "twitter:title", "title"],
  ["name", "twitter:description", "description"],
  ["name", "twitter:url", "url"],
];

const escapeAttr = (value) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function localizeHtml(html, lang) {
  const meta = LOCALE_META[lang];
  if (!meta) return html;
  const values = { ...meta, url: pageUrl(lang) };

  let out = html
    .replace(/<html lang="[^"]*"/, () => `<html lang="${lang}"`)
    .replace(
      /<title>[^<]*<\/title>/,
      () => `<title>${escapeAttr(meta.title)}</title>`,
    )
    .replace(
      /(<link rel="canonical" href=")[^"]*(")/,
      (_match, before, after) => `${before}${values.url}${after}`,
    );

  for (const [attr, name, field] of META_FIELDS) {
    out = out.replace(
      new RegExp(`(<meta\\s+${attr}="${name}"\\s+content=")[^"]*(")`),
      (_match, before, after) =>
        `${before}${escapeAttr(values[field])}${after}`,
    );
  }
  return out;
}
