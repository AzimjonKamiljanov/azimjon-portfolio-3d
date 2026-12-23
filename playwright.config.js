import { defineConfig } from "@playwright/test";

// 8080 is a common port; PW_PORT moves the preview server when it is taken.
const PORT = Number(process.env.PW_PORT) || 8198;

export default defineConfig({
  testDir: "./tests",
  snapshotPathTemplate: "{testDir}/reference/{projectName}/{arg}{ext}",
  testMatch: "**/*.spec.js",
  // A GPU-less CI runner renders this WebGL scene in software, which
  // takes roughly six times as long as a local machine. The per-test
  // ceiling has to clear the scaled waits inside each test, or the test
  // times out before its own assertions get a chance to run.
  timeout: process.env.CI ? 150000 : 30000,
  workers: 1,
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`,
    port: PORT,
    // Never reuse silently: another program on this port would be tested
    // instead of the site.
    reuseExistingServer: false,
  },
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  projects: [
    {
      name: "chrome",
      use: {
        channel: "chrome",
        headless: true,
        permissions: ["camera"],
        launchOptions: {
          args: [
            "--no-sandbox",
            "--disable-gpu-sandbox",
            "--use-gl=angle",
            // Vulkan only exists for this backend on Linux; elsewhere ANGLE
            // picks the native one, otherwise headless Chrome gets no WebGL.
            ...(process.platform === "linux" ? ["--use-angle=vulkan"] : []),
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
          ],
        },
      },
    },
  ],
});
