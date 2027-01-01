import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;

const size = (width: number, height: number) => ({
  viewport: { width, height },
});

/** The first word is the browser. CI runs one job for each browser. */
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `pnpm start --port ${PORT}`,
    port: PORT,
  },
  projects: [
    { name: "webkit iPhone SE", use: devices["iPhone SE"] },
    { name: "webkit iPhone 15", use: devices["iPhone 15"] },
    {
      name: "webkit iPhone 15 landscape",
      use: devices["iPhone 15 landscape"],
    },
    { name: "webkit iPad Mini", use: devices["iPad Mini"] },
    {
      name: "webkit iPad Mini landscape",
      use: devices["iPad Mini landscape"],
    },
    {
      name: "webkit Mac",
      use: { ...devices["Desktop Safari"], ...size(1440, 900) },
    },
    { name: "chromium Pixel 7", use: devices["Pixel 7"] },
    { name: "chromium Galaxy Tab S4", use: devices["Galaxy Tab S4"] },
    {
      name: "chromium small laptop",
      use: { ...devices["Desktop Chrome"], ...size(1024, 700) },
    },
    {
      name: "chromium laptop",
      use: { ...devices["Desktop Chrome"], ...size(1280, 720) },
    },
    {
      name: "chromium large screen",
      // Tall enough for all filters. See e2e/scroll.spec.ts.
      use: { ...devices["Desktop Chrome"], ...size(2560, 1700) },
    },
    {
      name: "firefox phone",
      use: { ...devices["Desktop Firefox"], ...size(390, 844) },
    },
    {
      name: "firefox tablet",
      use: { ...devices["Desktop Firefox"], ...size(820, 1180) },
    },
    {
      name: "firefox laptop",
      use: { ...devices["Desktop Firefox"], ...size(1440, 900) },
    },
  ],
});
