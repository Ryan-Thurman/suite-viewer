import { defineConfig } from "@playwright/test";

// Real-browser checks (`pnpm test:browser`). Not part of `pnpm test`, which runs jsdom specs only.
export default defineConfig({
  testDir: "test/browser",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  // Baselines differ per OS (fonts, antialiasing): keep one set per platform.
  snapshotPathTemplate: "{testDir}/__snapshots__/{platform}/{arg}{ext}",
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.0005, animations: "disabled" } },
  use: {
    baseURL: "http://localhost:5199",
    viewport: { width: 900, height: 600 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    reducedMotion: "reduce",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "pnpm exec vite --config test/browser/vite.config.ts --port 5199 --strictPort",
    url: "http://localhost:5199/",
    reuseExistingServer: !process.env.CI,
  },
});
