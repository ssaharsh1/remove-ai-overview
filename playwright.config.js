// End-to-end tests: load the built extension (dist/chrome) into Playwright's
// Chromium and check it against live Google Search. Run with
// `npm run test:e2e`, which builds dist/chrome first.
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "test/e2e",
  timeout: 60_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
});
