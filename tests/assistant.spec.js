import { test, expect } from "@playwright/test";
import { PANEL_TIMEOUT } from "./helpers/timeouts.js";

const json = (body) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify(body),
});

async function serve(page, { presence, config }) {
  await page.route("**/api/presence", (route) => route.fulfill(json(presence)));
  await page.route("**/api/config", (route) => route.fulfill(json(config)));
}

const OFF = {
  ok: true,
  turnstile: { enabled: false, siteKey: null },
  twin: { enabled: false },
};

test.describe("Presence and the AI chat", () => {
  test("presence shows the reported state, as text", async ({ page }) => {
    await serve(page, {
      presence: { ok: true, enabled: true, status: "away" },
      config: OFF,
    });
    await page.goto("/?lang=en");
    const badge = page.locator("#presence");
    await expect(badge).toBeVisible({ timeout: PANEL_TIMEOUT });
    await expect(badge).toHaveAttribute("data-state", "away");
    await expect(badge).toContainText("away");
  });

  test("presence switched off shows nothing", async ({ page }) => {
    await serve(page, {
      presence: { ok: true, enabled: false },
      config: OFF,
    });
    await page.goto("/");
    await page.waitForTimeout(2500);
    await expect(page.locator("#presence")).toBeHidden();
  });

  test("an unreachable Worker shows neither", async ({ page }) => {
    await page.route("**/api/**", (route) => route.abort());
    await page.goto("/");
    await page.waitForTimeout(2500);
    await expect(page.locator("#presence")).toBeHidden();
    await expect(page.locator("#twin-dock")).toBeHidden();
  });

  test("the chat stays hidden while the Worker says it is off", async ({
    page,
  }) => {
    await serve(page, {
      presence: { ok: true, enabled: false },
      config: OFF,
    });
    await page.goto("/");
    await page.waitForTimeout(2500);
    await expect(page.locator("#twin-dock")).toBeHidden();
  });
});
