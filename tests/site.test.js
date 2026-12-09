import { describe, it, expect } from "vitest";
import fs from "node:fs";
import worker, * as workerModule from "../worker.js";
import { LOCALE_META, META_FIELDS, localizeHtml } from "../src/i18n/seo.js";
import { localizeObject } from "../src/data/content.js";

const INDEX = fs.readFileSync("index.html", "utf8");

/** Stands in for the assets binding, including its SPA fallback. */
const ASSETS = {
  fetch: async (request) => {
    const { pathname } = new URL(request.url);
    const isImage = pathname === "/assets/moon_1024.webp";
    return new Response(isImage ? "img" : INDEX, {
      headers: {
        "Content-Type": isImage ? "image/webp" : "text/html",
        ETag: '"abc"',
      },
    });
  },
};

const get = (url) => worker.fetch(new Request(url), { ASSETS });

const { cacheControlFor } = workerModule;
const RESUME_PATH = "/assets/Azimjon_Kamiljanov_CV.pdf";

describe("worker entry module", () => {
  it("exports only what the Workers runtime accepts", () => {
    // workerd refuses to start when a named export is a plain value, and
    // importing the module in Node does not reveal that.
    for (const [name, value] of Object.entries(workerModule)) {
      if (name !== "default") expect(typeof value, name).toBe("function");
    }
  });
});

describe("cache policy", () => {
  it("marks only content-hashed bundles as immutable", () => {
    expect(cacheControlFor("/assets/main-_WL2Aijm.js")).toContain("immutable");
    expect(cacheControlFor("/assets/main-C4ijony9.css")).toContain("immutable");
  });

  it.each([
    RESUME_PATH,
    "/assets/moon_1024.webp",
    "/assets/earth_atmos_2048.webp",
    "/assets/space_ambient.mp3",
    "/mediapipe/hand_landmarker.task",
  ])("lets %s be updated in place", (path) => {
    expect(cacheControlFor(path)).not.toContain("immutable");
  });

  it("revalidates the resume every time", () => {
    expect(cacheControlFor(RESUME_PATH)).toContain("max-age=0");
  });
});

describe("worker routing", () => {
  it("404s a missing asset instead of serving the home page", async () => {
    const res = await get("https://azimjon.dev/assets/gone-abcdefgh.js");
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).not.toContain("immutable");
  });

  it("still serves a real asset", async () => {
    const res = await get("https://azimjon.dev/assets/moon_1024.webp");
    expect(res.status).toBe(200);
  });

  it("redirects www to the apex, keeping path and query", async () => {
    const res = await get("https://www.azimjon.dev/?lang=en");
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe("https://azimjon.dev/?lang=en");
  });

  it("redirects the old resume address", async () => {
    const res = await get(
      "https://azimjon.dev/assets/Azimjon_Kamiljanov_Resume.pdf",
    );
    expect(res.status).toBe(301);
    expect(res.headers.get("Location")).toBe(RESUME_PATH);
  });

  it("keeps the 404 page free of styles the CSP would block", async () => {
    const body = await (await get("https://azimjon.dev/nope")).text();
    expect(body).not.toMatch(/\sstyle=|<style/);
    expect(body).toContain("/404.css");
  });

  it.each(["en", "ru"])("serves a %s page head for ?lang", async (lang) => {
    const res = await get(`https://azimjon.dev/?lang=${lang}`);
    const body = await res.text();
    expect(body).toContain(`<html lang="${lang}"`);
    const title = LOCALE_META[lang].title.replaceAll("&", "&amp;");
    expect(body).toContain(`<title>${title}</title>`);
    expect(body).toContain(
      `<link rel="canonical" href="https://azimjon.dev/?lang=${lang}"`,
    );
    expect(res.headers.get("ETag")).toBeNull();
  });

  it.each(["uz", "xx", "__proto__"])("leaves ?lang=%s alone", async (lang) => {
    const body = await (await get(`https://azimjon.dev/?lang=${lang}`)).text();
    expect(body).toBe(INDEX);
  });
});

describe("page metadata", () => {
  it("has every per-language tag in index.html", () => {
    for (const [attr, name] of META_FIELDS) {
      expect(INDEX, name).toMatch(
        new RegExp(`<meta[ \\n]+${attr}="${name}"[ \\n]+content="`),
      );
    }
  });

  it("agrees with the Uzbek values written in index.html", () => {
    // Rewriting the page into its own language must change nothing that is
    // defined per language, or the two copies have drifted.
    expect(localizeHtml(INDEX, "uz")).toBe(INDEX);
  });

  it("contains no literal escape sequences", () => {
    expect(INDEX).not.toContain(String.raw`\x27`);
  });
});

describe("panel text", () => {
  const projects = JSON.parse(
    fs.readFileSync("src/data/projects.json", "utf8"),
  );

  it.each(["uz", "en", "ru"])("follows the chosen language: %s", (lang) => {
    for (const project of projects) {
      const view = localizeObject({ id: project.id }, lang);
      expect(view.content).toBe(project[lang].content);
    }
    expect(localizeObject({ id: "moon" }, lang).content).toBeTruthy();
  });

  it("offers no repository button for a private project", () => {
    const view = localizeObject({ id: "Neptune" }, "en");
    expect(view.actionUrl).toBeNull();
    expect(view.githubUrl).toBeNull();
  });
});
