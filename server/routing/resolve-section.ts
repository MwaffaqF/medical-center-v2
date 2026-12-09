import { isValidClinicSlug } from "@/lib/clinic-slug";
import { isLocale, type Locale } from "@/i18n/locales";
import { PREVIEW_PREFIX, SECTION_SUBDOMAIN } from "./url-builder";

/**
 * Host + path → section. Pure (no env), so the proxy and unit tests share it.
 *
 * `rewrite` is the internal path the request is served from: /m (marketing), /a (console),
 * /d (clinic dashboard), /c/{clinic} (clinic website). For clinic websites, `locale` is the
 * language segment right after the clinic (`/ar`, `/en`), if there is one.
 */
export type ResolvedSection =
  | { section: "admin" | "staff" | "marketing"; rewrite: string }
  | { section: "clinic"; slug: string; locale: Locale | null; rewrite: string }
  | { section: "not_found"; rewrite: null };

function join(prefix: string, pathname: string): string {
  return pathname === "/" ? prefix : `${prefix}${pathname}`;
}

function clinicSection(slug: string, rest: string): ResolvedSection {
  if (!isValidClinicSlug(slug)) return { section: "not_found", rewrite: null };
  const first = rest.split("/")[1];
  return { section: "clinic", slug, locale: isLocale(first) ? first : null, rewrite: join(`/c/${slug}`, rest) };
}

function fromPathFallback(pathname: string): ResolvedSection | null {
  const [, first = "", second = ""] = pathname.split("/");
  const head = `/${first}`;
  const rest = pathname.slice(head.length) || "/";
  if (head === PREVIEW_PREFIX.admin) return { section: "admin", rewrite: join("/a", rest) };
  if (head === PREVIEW_PREFIX.staff) return { section: "staff", rewrite: join("/d", rest) };
  if (head === PREVIEW_PREFIX.clinic) {
    if (!second) return { section: "not_found", rewrite: null };
    const afterSlug = rest.slice(second.length + 1) || "/";
    return clinicSection(second.toLowerCase(), afterSlug);
  }
  return null;
}

const INTERNAL_PREFIXES = ["a", "d", "c", "m"];

/** True when the path addresses an internal route group directly (/a, /d, /c, /m as a full segment). */
export function isInternalPath(pathname: string): boolean {
  const first = pathname.split("/")[1] ?? "";
  return INTERNAL_PREFIXES.includes(first);
}

export type RoutingOptions = {
  /** Path prefixes on the root host in development (local work without subdomains). */
  devFallbacks?: boolean;
  /** Path prefixes on the root host in any environment (PREVIEW_PATH_ROUTING, single-host deploys). */
  previewPaths?: boolean;
};

/** The proxy's routing options: dev fallbacks never apply in production; preview paths follow the flag. */
export function routingOptions(input: { nodeEnv: string; previewPathRouting: boolean }): Required<RoutingOptions> {
  return { devFallbacks: input.nodeEnv !== "production", previewPaths: input.previewPathRouting };
}

export function resolveSection(host: string, pathname: string, rootDomain: string, opts: RoutingOptions = {}): ResolvedSection {
  const h = host.toLowerCase();
  const root = rootDomain.toLowerCase();
  const suffix = `.${root}`;

  if (h.endsWith(suffix)) {
    const sub = h.slice(0, -suffix.length);
    if (sub === SECTION_SUBDOMAIN.admin) return { section: "admin", rewrite: join("/a", pathname) };
    if (sub === SECTION_SUBDOMAIN.staff) return { section: "staff", rewrite: join("/d", pathname) };
    if (sub === SECTION_SUBDOMAIN.root) return { section: "marketing", rewrite: join("/m", pathname) };
    if (sub && !sub.includes(".")) return clinicSection(sub, pathname);
    return { section: "not_found", rewrite: null };
  }

  if (h === root && (opts.devFallbacks || opts.previewPaths)) {
    const fallback = fromPathFallback(pathname);
    if (fallback) return fallback;
  }
  // Unknown hosts (custom domains may come later) fall through to the marketing page.
  return { section: "marketing", rewrite: join("/m", pathname) };
}

/** True for the root domain itself or a single-label subdomain of it (admin., staff., {clinic}.). */
function isPlatformHost(host: string, root: string): boolean {
  if (host === root) return true;
  if (!host.endsWith(`.${root}`)) return false;
  const sub = host.slice(0, -root.length - 1);
  return sub.length > 0 && !sub.includes(".");
}

/**
 * The host to route by (ported from Matjari). `Host` wins whenever it is under ROOT_DOMAIN, so a
 * client-sent `X-Forwarded-Host` is ignored for every real browser request. Only when `Host` is NOT
 * under ROOT_DOMAIN (Next's internal loopback fetch that renders a Server Action redirect, where
 * `Host` is e.g. localhost:3000) is `X-Forwarded-Host` used: its last entry, and only if it is the
 * root domain or a single-label subdomain of it, so it can never point outside the platform.
 */
export function requestHost(host: string | null, forwardedHost: string | null, rootDomain: string): string {
  const root = rootDomain.toLowerCase();
  const direct = (host ?? "").trim().toLowerCase();
  if (direct === root || direct.endsWith(`.${root}`)) return direct;
  const entries = (forwardedHost ?? "").split(",");
  const forwarded = entries[entries.length - 1].trim().toLowerCase();
  return forwarded && isPlatformHost(forwarded, root) ? forwarded : direct;
}
