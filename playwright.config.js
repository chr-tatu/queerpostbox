import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "tests",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A test that only passes on the second try is reported as "flaky" and
  // doesn't hold up a merge
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "phone", testMatch: "phone.spec.js", use: { ...devices["Pixel 7"] } },
    { name: "desktop", testMatch: "desktop.spec.js", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command:
      "bundle exec jekyll serve --config _config.yml,tests/jekyll.yml " +
      `--destination _site_test --host 127.0.0.1 --port ${PORT} --no-watch`,
    url: `http://127.0.0.1:${PORT}/`,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
