type Env = Record<string, string | undefined>;

const providerKeys = [
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "XAI_API_KEY",
  "TAVILY_API_KEY",
  "SCRAPE_DO_API_KEY",
];

function isSensitiveEnvKey(key: string) {
  return /(?:API_KEY|SECRET|TOKEN|PASSWORD|CREDENTIAL|DATABASE_URL(?:_UNPOOLED)?|ENCRYPTION_KEY)$/i.test(key);
}

export function createPlaywrightServerEnv({
  inheritedEnv,
  localEnv,
  productionEnv,
}: {
  inheritedEnv: Env;
  localEnv: Env;
  productionEnv: Env;
}): Record<string, string> {
  const localDatabaseUrl = localEnv.DATABASE_URL;
  if (!localDatabaseUrl) throw new Error("Playwright requires a local DATABASE_URL in .env.local.");

  if (productionEnv.DATABASE_URL) {
    const localHost = new URL(localDatabaseUrl).hostname;
    const productionHost = new URL(productionEnv.DATABASE_URL).hostname;
    if (localHost === productionHost) throw new Error("Playwright local and production database hosts must differ.");
  }

  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(inheritedEnv)) {
    if (value !== undefined) env[key] = isSensitiveEnvKey(key) ? "" : value;
  }
  for (const key of Object.keys(productionEnv)) env[key] = "";
  for (const [key, value] of Object.entries(localEnv)) {
    if (value !== undefined) env[key] = isSensitiveEnvKey(key) && !/^(?:DATABASE_URL(?:_UNPOOLED)?|AI_KEYS_ENCRYPTION_KEY|JOB_FIT_DATA_ENCRYPTION_KEY)$/.test(key) ? "" : value;
  }

  for (const key of providerKeys) env[key] = "";
  env.NEXTAUTH_URL = "http://127.0.0.1:3100";
  env.NEXTAUTH_SECRET = "playwright-local-verification-secret";
  return env;
}
