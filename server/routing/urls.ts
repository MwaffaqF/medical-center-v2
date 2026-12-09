import "server-only";
import { env } from "@/server/env";
import { createUrls } from "./url-builder";

export type { AppSection } from "./url-builder";

/**
 * The one place that builds section and clinic URLs for the configured deployment (see
 * ./url-builder.ts for both modes). Use `sectionPath` for in-section hrefs and redirects,
 * `sectionUrl` for links into another section, `clinicPath` for links inside a clinic website and
 * `clinicUrl` / `clinicDisplayHost` for links to a clinic website from elsewhere.
 */
export const { sectionPrefix, sectionPath, sectionUrl, clinicPrefix, clinicPath, clinicDisplayHost, clinicUrl } = createUrls({
  rootDomain: env.ROOT_DOMAIN,
  previewPaths: env.PREVIEW_PATH_ROUTING,
  secure: env.NODE_ENV === "production",
});
