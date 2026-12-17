import { defineConfig, devices } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createPlaywrightServerEnv } from "./lib/playwright-env";

const readEnvFile = (path: string) => existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
const serverEnv = createPlaywrightServerEnv({
  inheritedEnv: process.env,
  localEnv: readEnvFile(".env.local"),
  productionEnv: readEnvFile(".env.production.local"),
});

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 30_000,
  expect: {
    timeout: 8_000
  },
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry"
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 60_000,
    env: serverEnv
  },
  projects: [
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] }
    },
    {
      name: "desktop",
      use: { viewport: { width: 1440, height: 1000 } }
    },
    {
      name: "ultrawide",
      use: { viewport: { width: 1920, height: 1080 } }
    }
  ]
});
