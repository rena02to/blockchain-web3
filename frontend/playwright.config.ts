import { defineConfig, devices } from "@playwright/test";

const port = 3100;
const baseURL = "http://127.0.0.1:" + port;

export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  workers: 2,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    channel: process.env.BLOCK_TRADE_BROWSER || undefined,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port " + port,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
