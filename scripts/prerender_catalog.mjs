/**
 * Writes the page's text (src/ui/profilePage.js, in Uzbek) into index.html, so
 * that it is there before and without JavaScript. Run: npm run prerender
 */
import fs from "node:fs";
import { renderProfilePage } from "../src/ui/profilePage.js";
import { translations } from "../src/i18n/translations.js";

const INDEX = new URL("../index.html", import.meta.url);
const START = "<!-- profile:start -->";
const END = "<!-- profile:end -->";

const json = (name) =>
  JSON.parse(
    fs.readFileSync(new URL(`../src/data/${name}.json`, import.meta.url)),
  );

export function prerender(html) {
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  if (start < 0 || end < 0) throw new Error("profile markers not found");
  const page = renderProfilePage({
    lang: "uz",
    text: translations.ui.uz.page,
    profile: json("profile"),
    projects: json("projects"),
    skills: json("skills"),
  });
  return html.slice(0, start + START.length) + page + html.slice(end);
}

if (process.argv[1]?.endsWith("prerender_catalog.mjs")) {
  fs.writeFileSync(INDEX, prerender(fs.readFileSync(INDEX, "utf8")));
  console.log("index.html: page text regenerated from the data files.");
}
