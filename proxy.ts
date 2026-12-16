import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, PATH_LOCALE_HEADER } from "@/i18n/locales";
import { isInternalPath, requestHost, resolveSection, routingOptions } from "@/server/routing/resolve-section";
import { authSectionOf, sessionCookieName, sessionCookieRefresh } from "@/server/auth/session-cookie-policy";
import { env } from "@/server/env";

const YEAR_SECONDS = 60 * 60 * 24 * 365;

export function proxy(request: NextRequest) {
  const host = requestHost(request.headers.get("host"), request.headers.get("x-forwarded-host"), env.ROOT_DOMAIN);
  const { pathname, search } = request.nextUrl;
  if (isInternalPath(pathname)) return new NextResponse(null, { status: 404 });
  const resolved = resolveSection(
    host,
    pathname,
    env.ROOT_DOMAIN,
    routingOptions({ nodeEnv: env.NODE_ENV, previewPathRouting: env.PREVIEW_PATH_ROUTING }),
  );
  if (resolved.section === "not_found") return new NextResponse(null, { status: 404 });

  // The path language reaches the app only through this header; a client-sent copy is dropped.
  const headers = new Headers(request.headers);
  headers.delete(PATH_LOCALE_HEADER);
  const pathLocale = resolved.section === "clinic" ? resolved.locale : null;
  if (pathLocale) headers.set(PATH_LOCALE_HEADER, pathLocale);

  const url = request.nextUrl.clone();
  url.pathname = resolved.rewrite;
  url.search = search;
  const response = NextResponse.rewrite(url, { request: { headers } });
  // Remember the language a visitor reads a clinic website in (used when they come back to its bare address).
  if (pathLocale && request.cookies.get(LOCALE_COOKIE)?.value !== pathLocale) {
    response.cookies.set(LOCALE_COOKIE, pathLocale, { path: "/", maxAge: YEAR_SECONDS, sameSite: "lax" });
  }
  // Keep the section's sign-in cookie in step with the sliding session (the database row decides).
  const authSection = authSectionOf(resolved.section);
  const refresh = authSection
    ? sessionCookieRefresh({
        method: request.method,
        section: authSection,
        token: request.cookies.get(sessionCookieName(authSection))?.value,
        now: Date.now(),
        secure: env.NODE_ENV === "production",
      })
    : null;
  if (refresh) response.cookies.set(refresh.name, refresh.value, refresh.options);
  return response;
}

export const config = {
  // Skips Next internals, API routes and top-level static files only (e.g. /favicon.ico). Nested
  // paths that end in a file extension (/_c/dentaline/sitemap.xml) still go through the proxy, and
  // so do a clinic website's own /sitemap.xml, /robots.txt and /manifest.webmanifest.
  matcher: ["/((?!(?:api|_next)(?:/|$)|(?!(?:sitemap\\.xml|robots\\.txt|manifest\\.webmanifest)$)[^/]+\\.(?:ico|png|jpe?g|svg|webp|gif|css|js|map|txt|xml|woff2?|webmanifest)$).*)"],
};
