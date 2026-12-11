import { describe, it, expect } from "vitest";
import fs from "node:fs";

const projects = JSON.parse(fs.readFileSync("src/data/projects.json", "utf8"));
const skills = JSON.parse(fs.readFileSync("src/data/skills.json", "utf8"));
const byId = new Map(projects.map((p) => [p.id, p]));

describe("skills", () => {
  // A skill on the page is only as true as the project it points to. Each one
  // has to be named in that project's own description or tags.
  it.each(skills.flatMap((g) => Object.entries(g.skills)))(
    "%s is named by every project it cites",
    (skill, ids) => {
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        const project = byId.get(id);
        expect(project, id).toBeDefined();
        const text = JSON.stringify(project.en).toLowerCase();
        expect(text, `${skill} in ${id}`).toContain(skill.toLowerCase());
      }
    },
  );

  it("has a label in every language for every group", async () => {
    const { translations } = await import("../src/i18n/translations.js");
    for (const lang of ["uz", "en", "ru"]) {
      for (const { id } of skills) {
        expect(translations.ui[lang].page.skillGroups[id], lang).toBeTruthy();
      }
    }
  });
});
