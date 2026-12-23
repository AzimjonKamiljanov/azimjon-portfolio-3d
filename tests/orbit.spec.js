import { test, expect } from "@playwright/test";
test("the reader and clinic example work without a backend", async ({
  page,
}) => {
  await page.goto("/?lang=en");
  await page.click("#reader");
  await page.click('.project-open[data-target="Mercury"]');
  await page.click("#project-world summary");
  await page.getByText("09:30", { exact: true }).click();
  await expect(page.locator("#project-world")).toContainText("Booked · 09:30");
  await page.keyboard.press("Escape");
  await expect(page.locator("#projects")).toBeVisible();
  await page.click("#home-link");
  await expect(page.locator("#intro-name")).toBeVisible();
});
test("paused hero stops drawing, and interaction wakes it", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__solarEngine?.composer);
  await page.click("#telemetry-island-toggle");
  await page.click("#motion-toggle-btn");
  await page.waitForTimeout(3100);
  const frames = () => page.evaluate(() => window.__renderer.info.render.frame);
  const frame = await frames();
  await page.waitForTimeout(450);
  expect(await frames()).toBe(frame);
  await page.click("#motion-toggle-btn");
  await expect.poll(frames).toBeGreaterThan(frame);
});
test("Ultra loads its compressed texture only on request", async ({ page }) => {
  const requests = [];
  page.on("request", (r) => {
    if (/ktx2|mediapipe/.test(r.url())) requests.push(r.url());
  });
  await page.goto("/");
  await page.waitForFunction(() => window.__solarEngine?.composer);
  expect(requests).toEqual([]);
  await page.click("#telemetry-island-toggle");
  await page.click("#quality-switch");
  await page.waitForFunction(
    () =>
      window.__solarEngine.getObject("Earth").material.uniforms.uNight.value
        .isCompressedTexture,
    {},
    { timeout: 12000 },
  );
  await page.click("#daylight");
  await expect(page.locator("#daylight")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(requests.some((u) => u.includes("mediapipe"))).toBe(false);
});
test("static profile avoids the renderer and can return to 3D", async ({
  page,
}) => {
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/?view=profile&lang=en");
  await expect(page.locator("#reader-name")).toBeVisible();
  await expect(page.locator("#canvas-container canvas")).toHaveCount(0);
  expect(
    requests.some(
      (url) => url.includes("/boot-") || url.includes("mediapipe/"),
    ),
  ).toBe(false);
  await page.click("#reader-back");
  await expect(page.locator("#canvas-container canvas")).toBeVisible();
});
test("a tour can finish at the contact form without another loop", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__solarEngine?.composer);
  await page.click("#tour-toggle-btn");
  await page.click("#tour-prev-btn");
  await expect(page.locator("#tour-counter-text")).toContainText("11 / 11");
  await expect(page.locator("#moon-terminal-container")).toBeVisible({
    timeout: 11000,
  });
  await expect(page.locator("#tour-hud")).toBeHidden();
});
