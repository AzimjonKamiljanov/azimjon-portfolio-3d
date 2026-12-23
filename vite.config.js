import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// `__dirname` is not defined in an ES module. It happened to work before
// because Vite transpiles its own config, but that is an implementation
// detail, not a guarantee.
const rootDir = dirname(fileURLToPath(import.meta.url));

// Vite only serves static files. Make local capability discovery explicit and
// fail closed for delivery. This middleware is absent from the Worker build.
function previewApi(server) {
  server.middlewares.use((req, res, next) => {
    const path = req.url?.split("?")[0];
    if (!["/api/config", "/api/presence", "/api/contact"].includes(path))
      return next();
    res.setHeader("Content-Type", "application/json");
    if (path === "/api/contact") {
      res.statusCode = 503;
      res.end(JSON.stringify({ ok: false, error: "preview" }));
      return;
    }
    res.end(
      JSON.stringify(
        path === "/api/config"
          ? {
              ok: true,
              twin: { enabled: false },
              turnstile: { enabled: false },
            }
          : { ok: true, enabled: false },
      ),
    );
  });
}
export default defineConfig({
  plugins: [
    {
      name: "local-capabilities",
      configureServer: previewApi,
      configurePreviewServer: previewApi,
    },
  ],
  root: ".",
  publicDir: "public",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "esnext",
    minify: "esbuild",
    chunkSizeWarningLimit: 600,
    // "hidden" emits the maps but writes no sourceMappingURL comment, so the
    // browser never fetches them and the site does not hand every visitor a
    // 479 KB map plus the unminified source. They stay in dist/ for anyone
    // debugging a stack trace from errors.js locally.
    sourcemap: "hidden",
    rollupOptions: {
      input: {
        main: resolve(rootDir, "index.html"),
      },
      output: {
        manualChunks: {
          three: ["three"],
          gsap: ["gsap"],
          // The trilingual dictionary is 115 KB of string data that changes
          // far less often than the application code around it. As part of
          // the main chunk, every copy edit anywhere in src/ invalidated it
          // for returning visitors; as its own chunk it stays cached across
          // deploys and is parsed off the main bundle's critical path.
          i18n: ["./src/i18n/translations.js"],
        },
      },
    },
  },
  server: {
    port: 8197,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.local-archive/**",
        "**/.dev.vars*",
        "**/.wrangler/**",
        "**/audit-output/**",
      ],
    },
    watch: { ignored: ["**/.local-archive/**", "**/audit-output/**"] },
    host: "127.0.0.1",
  },
});
