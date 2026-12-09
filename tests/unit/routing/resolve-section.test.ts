import { describe, expect, it } from "vitest";
import { isInternalPath, requestHost, resolveSection, routingOptions } from "@/server/routing/resolve-section";

const ROOT = "mc.test";
const sub = { devFallbacks: false, previewPaths: false };
const preview = { devFallbacks: false, previewPaths: true };

describe("resolveSection: subdomain mode", () => {
  it("routes the root domain and www to the marketing page", () => {
    expect(resolveSection("mc.test", "/", ROOT, sub)).toEqual({ section: "marketing", rewrite: "/m" });
    expect(resolveSection("www.mc.test", "/about", ROOT, sub)).toEqual({ section: "marketing", rewrite: "/m/about" });
  });

  it("routes admin. and staff. to the console and the dashboard", () => {
    expect(resolveSection("admin.mc.test", "/", ROOT, sub)).toEqual({ section: "admin", rewrite: "/a" });
    expect(resolveSection("staff.mc.test", "/login", ROOT, sub)).toEqual({ section: "staff", rewrite: "/d/login" });
  });

  it("routes any other single-label subdomain to that clinic's website, with its path language", () => {
    expect(resolveSection("dentaline.mc.test", "/", ROOT, sub)).toEqual({
      section: "clinic",
      slug: "dentaline",
      locale: null,
      rewrite: "/c/dentaline",
    });
    expect(resolveSection("DentaLine.MC.test", "/en/doctors", ROOT, sub)).toEqual({
      section: "clinic",
      slug: "dentaline",
      locale: "en",
      rewrite: "/c/dentaline/en/doctors",
    });
  });

  it("refuses deeper subdomains and invalid clinic addresses", () => {
    expect(resolveSection("a.b.mc.test", "/", ROOT, sub).section).toBe("not_found");
    expect(resolveSection("-bad.mc.test", "/", ROOT, sub).section).toBe("not_found");
  });

  it("does not treat path prefixes as sections on the root domain without dev fallbacks or preview mode", () => {
    expect(resolveSection("mc.test", "/_admin", ROOT, sub)).toEqual({ section: "marketing", rewrite: "/m/_admin" });
  });

  it("sends unknown hosts to the marketing page", () => {
    expect(resolveSection("example.org", "/", ROOT, sub)).toEqual({ section: "marketing", rewrite: "/m" });
  });
});

describe("resolveSection: preview path mode", () => {
  it("routes /_admin, /_staff and /_c/{clinic}", () => {
    expect(resolveSection("mc.test", "/_admin", ROOT, preview)).toEqual({ section: "admin", rewrite: "/a" });
    expect(resolveSection("mc.test", "/_admin/login", ROOT, preview)).toEqual({ section: "admin", rewrite: "/a/login" });
    expect(resolveSection("mc.test", "/_staff", ROOT, preview)).toEqual({ section: "staff", rewrite: "/d" });
    expect(resolveSection("mc.test", "/_c/dentaline", ROOT, preview)).toEqual({
      section: "clinic",
      slug: "dentaline",
      locale: null,
      rewrite: "/c/dentaline",
    });
    expect(resolveSection("mc.test", "/_c/DentaLine/ar/sitemap.xml", ROOT, preview)).toEqual({
      section: "clinic",
      slug: "dentaline",
      locale: "ar",
      rewrite: "/c/dentaline/ar/sitemap.xml",
    });
  });

  it("needs a full segment match for prefixes", () => {
    expect(resolveSection("mc.test", "/_adminx", ROOT, preview)).toEqual({ section: "marketing", rewrite: "/m/_adminx" });
  });

  it("refuses /_c without a clinic, and reserved or invalid clinic addresses", () => {
    expect(resolveSection("mc.test", "/_c", ROOT, preview).section).toBe("not_found");
    expect(resolveSection("mc.test", "/_c/admin", ROOT, preview).section).toBe("not_found");
    expect(resolveSection("mc.test", "/_c/staff/ar", ROOT, preview).section).toBe("not_found");
    expect(resolveSection("mc.test", "/_c/bad_slug", ROOT, preview).section).toBe("not_found");
  });

  it("keeps the root page as marketing", () => {
    expect(resolveSection("mc.test", "/", ROOT, preview)).toEqual({ section: "marketing", rewrite: "/m" });
  });
});

describe("routingOptions", () => {
  it("never enables dev fallbacks in production", () => {
    expect(routingOptions({ nodeEnv: "production", previewPathRouting: false })).toEqual({ devFallbacks: false, previewPaths: false });
    expect(routingOptions({ nodeEnv: "production", previewPathRouting: true })).toEqual({ devFallbacks: false, previewPaths: true });
    expect(routingOptions({ nodeEnv: "development", previewPathRouting: false })).toEqual({ devFallbacks: true, previewPaths: false });
  });
});

describe("isInternalPath", () => {
  it("matches the internal prefixes as full first segments only", () => {
    for (const path of ["/a", "/a/login", "/d", "/d/x", "/c/dentaline", "/m"]) expect(isInternalPath(path)).toBe(true);
    for (const path of ["/", "/about", "/ar", "/_admin", "/apple", "/doctors"]) expect(isInternalPath(path)).toBe(false);
  });
});

describe("requestHost", () => {
  it("uses Host whenever it is under the root domain, ignoring X-Forwarded-Host", () => {
    expect(requestHost("dentaline.mc.test", "admin.mc.test", ROOT)).toBe("dentaline.mc.test");
    expect(requestHost("mc.test", "admin.mc.test", ROOT)).toBe("mc.test");
  });

  it("falls back to the last X-Forwarded-Host entry only when it is a platform host", () => {
    expect(requestHost("localhost:3000", "evil.example, staff.mc.test", ROOT)).toBe("staff.mc.test");
    expect(requestHost("localhost:3000", "evil.example", ROOT)).toBe("localhost:3000");
    expect(requestHost("localhost:3000", "a.b.mc.test", ROOT)).toBe("localhost:3000");
  });
});
