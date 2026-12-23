import { test, expect } from "@playwright/test";
import { CANVAS_TIMEOUT, PANEL_TIMEOUT } from "./helpers/timeouts.js";

/** The landing view and the direct solar system shortcut. */
async function open(page, url = "/#about") {
  await page.goto(url);
  await page.waitForSelector("#canvas-container canvas", {
    timeout: CANVAS_TIMEOUT,
  });
}

test.describe("First visit", () => {
  test("the home page opens over Tashkent and #system opens on the planets", async ({
    page,
  }) => {
    await open(page, "/");
    await expect(page.locator("#intro-card")).toBeVisible();
    await expect(page.locator("#local-time")).toContainText("UTC+5");
    await open(page, "/?lang=en#system");
    await expect(page.locator("html")).toHaveAttribute("data-view", "system");
    await expect(page.locator("#system-role")).toBeVisible();
    await expect(page.locator("#intro-card")).toBeHidden();
  });

  test("says who this is and does not open the guide by itself", async ({
    page,
  }) => {
    await open(page);
    await expect(page.locator("#intro-card")).toBeVisible({
      timeout: PANEL_TIMEOUT,
    });
    // The guide used to appear 1.2 s after loading.
    await page.waitForTimeout(2500);
    await expect(page.locator("#guide-modal-container")).toBeHidden();
  });

  test("intro buttons reach projects and the contact form", async ({
    page,
  }) => {
    await open(page);
    await page.click("#intro-projects-btn");
    await expect(page.locator("#catalog-modal")).toBeVisible();
    await expect(page.locator("#intro-card")).toBeHidden();
    await page.keyboard.press("Escape");

    await page.click("#intro-contact-btn");
    await expect(page.locator("#moon-terminal-container")).toBeVisible({
      timeout: PANEL_TIMEOUT,
    });
  });

  test("the opening text is the page's own, not a dismissible card", async ({
    page,
  }) => {
    // It used to have a close button and stay closed on later visits, which
    // left a returning recruiter with no name on the screen.
    await open(page);
    await expect(page.locator("h1#intro-name")).toHaveText(
      /Azimjon\s+Kamiljanov/,
    );
    await expect(page.locator("#intro-close-btn")).toHaveCount(0);
  });

  test("the text is readable before WebGL and without it", async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(type) ? null : real.call(this, type, ...rest);
      };
    });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/no-webgl/, {
      timeout: PANEL_TIMEOUT,
    });
    await expect(page.locator("#intro-name")).toBeVisible();
    await expect(page.locator("#skills h2")).toBeAttached();
    // Panels still open: they never depended on the scene.
    await page.click("#intro-contact-btn");
    await expect(page.locator("#moon-terminal-container")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.click("#catalog-btn");
    await expect(page.locator("#catalog-modal")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("skills name only projects that list them", async ({ page }) => {
    await open(page, "/?lang=en#about");
    const groups = page.locator("#skills .skill-group");
    expect(await groups.count()).toBe(5);
    await expect(page.locator("#skills")).toContainText("Cyber Agent");
  });

  test("?lang= wins over the remembered language and follows the switcher", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("portfolio_lang", "uz"),
    );
    await open(page, "/?lang=en#about");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#intro-projects-btn")).toHaveText("Projects");
    await expect(page).toHaveTitle(/developer \(student\)/);

    await page.click('button[data-lang="ru"]');
    await expect(page).toHaveURL(/\?lang=ru#about$/);
    await page.click('button[data-lang="uz"]');
    await expect(page).toHaveURL(/\/#about$/);
  });

  test("project panels are written in the chosen language", async ({
    page,
  }) => {
    await open(page, "/?lang=en#about");
    await page
      .locator('.planet-label[data-target="Mercury"]')
      .dispatchEvent("click");
    const panel = page.locator("#info-panel");
    await expect(panel).toBeVisible({ timeout: PANEL_TIMEOUT });
    await expect(panel).toContainText("server-rendered web application");

    await page.evaluate(() =>
      document.querySelector('.lang-btn[data-lang="uz"]').click(),
    );
    await expect(panel).toContainText("server tomonda render");
  });

  test("a page opened in English has an English catalogue", async ({
    page,
  }) => {
    await open(page, "/?lang=en#about");
    await page.click("#intro-projects-btn");
    // The Sun is the profile, so the first card is the first planet.
    await expect(page.locator(".catalog-card").first()).toContainText(
      "Patient and appointment records",
    );
  });

  test("a private project has no repository button", async ({ page }) => {
    await open(page);
    await page
      .locator('.planet-label[data-target="Neptune"]')
      .dispatchEvent("click");
    await expect(page.locator("#info-panel")).toBeVisible({
      timeout: PANEL_TIMEOUT,
    });
    await expect(page.locator("#info-github-btn")).toBeHidden();
    await expect(page.locator("#info-action-btn")).toBeHidden();
  });
});
