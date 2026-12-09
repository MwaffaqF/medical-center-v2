// Loaded by playwright.preview.config.ts before the base config, so the base config keeps preview
// path mode on one host (instead of pinning subdomain mode) for the web server and fixtures.
process.env.MC_E2E_MODE = "preview";
process.env.ROOT_DOMAIN = "localhost:3000";
process.env.PREVIEW_PATH_ROUTING = "true";
