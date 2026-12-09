/**
 * Builds the resume from the same data the site shows, so the two cannot
 * disagree. Every skill and bullet below has to be visible in a repository or
 * on the site itself.
 *
 * Run: npm run resume   (needs an installed Google Chrome)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) =>
  JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const profile = read("src/data/profile.json");

const OUTPUT = "public/assets/Azimjon_Kamiljanov_CV.pdf";
const EMAIL = "azimjonkomiljonov907@gmail.com";

const SKILLS = [
  ["Languages", "Python, JavaScript, HTML, CSS"],
  ["Web & 3D", "Three.js, WebGL, GLSL, Vite, Express, EJS"],
  [
    "Bots & voice AI",
    "python-telegram-bot, aiosqlite, Gemini Live, faster-whisper, Ollama",
  ],
  ["Delivery", "Cloudflare Workers, Docker, GitHub Actions, Git, Linux"],
];

const PROJECTS = [
  {
    name: "3D Solar System portfolio",
    stack: "Three.js, GLSL, Vite, Cloudflare Workers",
    url: "github.com/AzimjonKamiljanov/azimjon-portfolio-3d",
    points: [
      "Trilingual 3D site in vanilla Three.js with optional in-browser hand control (MediaPipe).",
      "Contact API on Cloudflare Workers with a strict Content Security Policy, origin checks and rate limiting; unit and browser tests run in CI.",
    ],
  },
  {
    name: "Cyber Agent",
    stack: "Python, Gemini Live, faster-whisper, Ollama",
    note: "private repository",
    points: [
      "Voice assistant that speaks Uzbek and controls a workstation through a policy-controlled tool layer.",
      "Three voice modes, from low-latency streaming to a fully local pipeline.",
    ],
  },
  {
    name: "Mafia / Detective Telegram bot",
    stack: "Python, python-telegram-bot, aiosqlite, Docker",
    url: "github.com/AzimjonKamiljanov/mafia-bot",
    points: [
      "Asynchronous multiplayer game bot in Uzbek with roles, voting and game phases; deployable with Docker.",
    ],
  },
  {
    name: "CareTrack Clinic",
    stack: "Node.js, Express, EJS, sql.js",
    url: "github.com/AzimjonKamiljanov/caretrack-clinic",
    points: [
      "Server-rendered patient and appointment records with session sign-in, bcrypt password hashing and QR codes.",
    ],
  },
];

const escape = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const link = (url, label = url) =>
  `<a href="https://${url}">${escape(label)}</a>`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${profile.name} — CV</title>
<style>
  @page { size: A4; margin: 14mm 15mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font: 10pt/1.45 "Segoe UI", Arial, sans-serif; color: #0f172a; }
  a { color: #0369a1; text-decoration: none; }
  header { border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
  h1 { font-size: 22pt; line-height: 1.15; }
  .role { font-size: 11.5pt; font-weight: 600; color: #0369a1; }
  .contacts { margin-top: 4px; font-size: 9.5pt; }
  h2 { margin: 14px 0 6px; font-size: 10.5pt; text-transform: uppercase;
       letter-spacing: .06em; border-bottom: 1px solid #cbd5e1; padding-bottom: 2px; }
  .row { display: flex; justify-content: space-between; gap: 12px; }
  .meta { color: #475569; font-size: 9pt; }
  dl { display: grid; grid-template-columns: 32mm 1fr; row-gap: 2px; }
  dt { font-weight: 600; }
  article { margin-bottom: 8px; break-inside: avoid; }
  ul { padding-left: 16px; }
</style></head><body>
<header>
  <h1>${profile.name}</h1>
  <p class="role">${escape(profile.title.en)}</p>
  <p class="contacts">Tashkent, Uzbekistan &middot;
    <a href="mailto:${EMAIL}">${EMAIL}</a> &middot;
    ${link("t.me/KamiljanovAzimjon", "Telegram @KamiljanovAzimjon")}<br>
    ${link("azimjon.dev")} &middot; ${link("github.com/AzimjonKamiljanov")}</p>
</header>

<h2>Summary</h2>
<p>Student developer working mostly in Python and JavaScript on voice AI
assistants, Telegram bots, web applications and 3D interfaces. Studying
artificial intelligence at PDP University and cybersecurity at School 21.</p>

<h2>Education</h2>
${profile.education
  .map(
    (
      item,
    ) => `<div class="row"><p><strong>${item.institution}</strong> — ${escape(item.degree.en)}</p>
<p class="meta">${item.period}</p></div>`,
  )
  .join("\n")}

<h2>Skills</h2>
<dl>${SKILLS.map(([key, value]) => `<dt>${escape(key)}</dt><dd>${escape(value)}</dd>`).join("")}</dl>

<h2>Projects</h2>
${PROJECTS.map(
  (project) => `<article>
  <div class="row"><p><strong>${escape(project.name)}</strong></p><p class="meta">${escape(project.stack)}</p></div>
  <p class="meta">${project.url ? link(project.url) : escape(project.note)}</p>
  <ul>${project.points.map((point) => `<li>${escape(point)}</li>`).join("")}</ul>
</article>`,
).join("\n")}

<h2>Languages</h2>
<p>${profile.languages.map((l) => `${l.name} (${l.cefr === "Native" ? "native" : `${l.cefr}, ${l.level.toLowerCase()}`})`).join(" &middot; ")}</p>
</body></html>`;

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.pdf({
    path: path.join(root, OUTPUT),
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
  });
  console.log(`Wrote ${OUTPUT}`);
} finally {
  await browser.close();
}
