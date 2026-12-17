import assert from "node:assert/strict";
import test from "node:test";
import { createPlaywrightServerEnv } from "./playwright-env";

test("Playwright server uses local database settings and clears inherited production credentials", () => {
  const env = createPlaywrightServerEnv({
    inheritedEnv: {
      PATH: "/bin",
      DATABASE_URL: "postgresql://inherited-production/db",
      DATABASE_URL_UNPOOLED: "postgresql://inherited-production-unpooled/db",
      OPENAI_API_KEY: "inherited-secret",
    },
    localEnv: {
      DATABASE_URL: "postgresql://local.neon.tech/dev",
      AI_KEYS_ENCRYPTION_KEY: "local-encryption-key",
      GEMINI_API_KEY: "local-provider-key",
    },
    productionEnv: {
      DATABASE_URL: "postgresql://production.neon.tech/prod",
      VERCEL_OIDC_TOKEN: "production-token",
      TAVILY_API_KEY: "production-research-key",
    },
  });

  assert.equal(env.PATH, "/bin");
  assert.equal(env.DATABASE_URL, "postgresql://local.neon.tech/dev");
  assert.equal(env.DATABASE_URL_UNPOOLED, "");
  assert.equal(env.AI_KEYS_ENCRYPTION_KEY, "local-encryption-key");
  assert.equal(env.GEMINI_API_KEY, "");
  assert.equal(env.OPENAI_API_KEY, "");
  assert.equal(env.VERCEL_OIDC_TOKEN, "");
  assert.equal(env.TAVILY_API_KEY, "");
  assert.equal(env.NEXTAUTH_URL, "http://127.0.0.1:3100");
  assert.equal(env.NEXTAUTH_SECRET, "playwright-local-verification-secret");
});

test("Playwright refuses a local database URL that matches production", () => {
  assert.throws(
    () => createPlaywrightServerEnv({
      inheritedEnv: {},
      localEnv: { DATABASE_URL: "postgresql://same.neon.tech/db" },
      productionEnv: { DATABASE_URL: "postgresql://same.neon.tech/db" },
    }),
    /local and production database hosts must differ/i,
  );
});

test("Playwright requires an explicit local database URL", () => {
  assert.throws(
    () => createPlaywrightServerEnv({ inheritedEnv: {}, localEnv: {}, productionEnv: {} }),
    /requires a local DATABASE_URL in \.env\.local/i,
  );
});
