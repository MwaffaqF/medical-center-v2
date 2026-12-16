import { describe, expect, it } from "vitest";
import { config } from "@/proxy";

// The matcher is a path-to-regexp pattern made only of a regex group, so it reads as a regex here.
const matcher = new RegExp(`^${config.matcher[0]}$`);

describe("proxy matcher", () => {
  it("skips Next internals, API routes and top-level static files", () => {
    for (const path of ["/_next/static/x.js", "/api/upload", "/favicon.ico", "/icon.png", "/logo.svg", "/foo.txt", "/feed.xml"]) {
      expect(matcher.test(path), path).toBe(false);
    }
  });

  it("runs on pages and on nested paths that end in a file extension", () => {
    for (const path of ["/", "/_admin", "/_c/dentaline/ar", "/_c/dentaline/sitemap.xml", "/_staff/manifest.webmanifest", "/a"]) {
      expect(matcher.test(path), path).toBe(true);
    }
  });

  it("runs on a clinic website's own sitemap, robots and manifest at the top of its host", () => {
    for (const path of ["/sitemap.xml", "/robots.txt", "/manifest.webmanifest"]) {
      expect(matcher.test(path), path).toBe(true);
    }
  });
});
