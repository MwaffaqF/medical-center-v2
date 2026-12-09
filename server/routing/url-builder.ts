/**
 * Pure URL building for every section (no env, no `server-only`, so client components and the
 * proxy can use it). Server code uses the env-bound functions in ./urls.ts; nothing else builds
 * section or clinic URLs.
 *
 * Subdomain mode: marketing on ROOT_DOMAIN, the clinic dashboard on staff.ROOT_DOMAIN, the console
 * on admin.ROOT_DOMAIN, clinic websites on {clinic}.ROOT_DOMAIN; in-section paths are host-relative.
 * Preview path mode (PREVIEW_PATH_ROUTING): everything on ROOT_DOMAIN, under /_staff, /_admin and
 * /_c/{clinic}.
 */

export type AppSection = "marketing" | "staff" | "admin";

/** Path prefixes of preview path mode (also accepted as dev fallbacks by resolveSection). */
export const PREVIEW_PREFIX = { admin: "/_admin", staff: "/_staff", clinic: "/_c" } as const;

/** Subdomains of the platform's own sections. */
export const SECTION_SUBDOMAIN = { admin: "admin", staff: "staff", root: "www" } as const;

const SUBDOMAIN: Record<AppSection, string | null> = { marketing: null, staff: "staff", admin: "admin" };

export type UrlConfig = { rootDomain: string; previewPaths: boolean; secure: boolean };

/** `prefix` + a section-relative `path` ("/" alone maps to the bare prefix). */
export function joinPath(prefix: string, path: string): string {
  // "//host" and "/\host" would leave the site (browsers treat a backslash like a slash).
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) {
    throw new Error(`not a section-relative path: ${path}`);
  }
  if (!prefix) return path;
  if (path === "/") return prefix;
  return path.startsWith("/?") || path.startsWith("/#") ? `${prefix}${path.slice(1)}` : `${prefix}${path}`;
}

export function createUrls(config: UrlConfig) {
  const root = config.rootDomain.toLowerCase();
  const scheme = config.secure ? "https" : "http";

  const sectionPrefix = (section: AppSection): string =>
    config.previewPaths && section !== "marketing" ? PREVIEW_PREFIX[section] : "";

  /** In-section href or redirect target for a section-relative path. */
  const sectionPath = (section: AppSection, path: string): string => joinPath(sectionPrefix(section), path);

  /** Absolute URL (with scheme) for a link into another section. */
  const sectionUrl = (section: AppSection, path: string): string => {
    const sub = config.previewPaths ? null : SUBDOMAIN[section];
    const host = sub ? `${sub}.${root}` : root;
    const rel = sectionPath(section, path);
    return `${scheme}://${host}${rel === "/" ? "" : rel}`;
  };

  /** The path prefix of a clinic website on its own host ("" in subdomain mode). */
  const clinicPrefix = (slug: string): string => (config.previewPaths ? `${PREVIEW_PREFIX.clinic}/${slug}` : "");

  /** In-site href for a path on a clinic's website (used by the website's own links). */
  const clinicPath = (slug: string, path: string): string => joinPath(clinicPrefix(slug), path);

  /** A clinic's address as shown in the UI, without scheme. */
  const clinicDisplayHost = (slug: string): string =>
    config.previewPaths ? `${root}${PREVIEW_PREFIX.clinic}/${slug}` : `${slug}.${root}`;

  /** Absolute URL of a page on a clinic's website. */
  const clinicUrl = (slug: string, path = "/"): string => {
    const rel = joinPath("", path);
    return `${scheme}://${clinicDisplayHost(slug)}${rel === "/" ? "" : rel}`;
  };

  return { sectionPrefix, sectionPath, sectionUrl, clinicPrefix, clinicPath, clinicDisplayHost, clinicUrl };
}
