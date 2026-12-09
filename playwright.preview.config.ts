import "./tests/e2e/support/preview-env";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * The same app in preview path mode (PREVIEW_PATH_ROUTING=true, ROOT_DOMAIN=localhost:3000), as on
 * a single vercel.app address: sections live under /_staff, /_admin and /_c/{clinic}. Runs every
 * flow spec with path URLs, plus preview-only routing checks.
 */
export default defineConfig({
  ...base,
  testIgnore: undefined,
  testMatch: ["**/*.spec.ts"],
  outputDir: "test-results/preview",
});
