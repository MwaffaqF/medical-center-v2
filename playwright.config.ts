import "dotenv/config";
import { defineConfig } from "@playwright/test";
import { resolveTestDatabaseUrl } from "./tests/setup/test-db-url";

// Browser tests never touch the dev database: the web server, global setup and fixtures all use
// the test database. Workers inherit this process's environment.
process.env.DATABASE_URL = resolveTestDatabaseUrl();
// The seed and migrations prefer DIRECT_URL; pin it to the test database too.
process.env.DIRECT_URL = process.env.DATABASE_URL;
// Subdomain mode is pinned so a PREVIEW_PATH_ROUTING or ROOT_DOMAIN from the shell or .env never
// leaks into the web server or fixtures. The preview config loads preview-env.ts first.
if (process.env.MC_E2E_MODE !== "preview") {
  process.env.ROOT_DOMAIN = "mc.localhost:3000";
  process.env.PREVIEW_PATH_ROUTING = "false";
}
process.env.AUDIT_SALT ??= "test-audit-salt-0123456789";
process.env.TRUSTED_PROXY_HOPS ??= "0";
// Console two-factor on, as in production once the owner sets it.
process.env.SECRETS_KEY ??= "e2e-secrets-key-0123456789-abcdefghij";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  // Preview-path-mode-only specs run under playwright.preview.config.ts.
  testIgnore: "preview/**",
  globalSetup: "./tests/e2e/support/global-setup.ts",
  timeout: 60_000,
  // One retry absorbs dev-server slowness under parallel load; Playwright reports such tests as "flaky".
  retries: 1,
  expect: { timeout: 15_000 },
  use: {
    viewport: { width: 390, height: 844 },
    baseURL: "http://localhost:3000",
  },
  webServer: {
    command: "npm run dev",
    port: 3000,
    // Never reuse a server that might be connected to the dev database.
    reuseExistingServer: false,
    timeout: 180_000,
    env: { ...(process.env as Record<string, string>), DATABASE_URL: process.env.DATABASE_URL },
  },
});
