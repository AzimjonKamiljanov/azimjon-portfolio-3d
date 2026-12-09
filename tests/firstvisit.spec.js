import { test, expect } from "@playwright/test";
import { CANVAS_TIMEOUT, PANEL_TIMEOUT } from "./helpers/timeouts.js";

async function open(page, url = "/") {
  await page.goto(url);
  await page.waitForSelector("#canvas-container canvas", {
    timeout: CANVAS_TIMEOUT,
  });
}

test.describe("First visit", () => {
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

  test("a closed intro stays closed after a reload", async ({ page }) => {
    await open(page);
    await page.click("#intro-close-btn");
    await expect(page.locator("#intro-card")).toBeHidden();
    await open(page);
    await expect(page.locator("#intro-card")).toBeHidden();
  });

  test("?lang= wins over the remembered language and follows the switcher", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("portfolio_lang", "uz"),
    );
    await open(page, "/?lang=en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#intro-projects-btn")).toHaveText("Projects");
    await expect(page).toHaveTitle(/developer \(student\)/);

    await page.click('button[data-lang="ru"]');
    await expect(page).toHaveURL(/\?lang=ru$/);
    await page.click('button[data-lang="uz"]');
    await expect(page).toHaveURL(/\/$/);
  });

  test("project panels are written in the chosen language", async ({
    page,
  }) => {
    await open(page, "/?lang=en");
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
    await open(page, "/?lang=en");
    await page.click("#intro-projects-btn");
    await expect(page.locator(".catalog-card").nth(1)).toContainText(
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
