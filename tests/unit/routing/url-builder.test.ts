import { describe, expect, it } from "vitest";
import { createUrls, joinPath } from "@/server/routing/url-builder";

describe("joinPath", () => {
  it("joins a prefix and a section-relative path", () => {
    expect(joinPath("", "/login")).toBe("/login");
    expect(joinPath("/_staff", "/")).toBe("/_staff");
    expect(joinPath("/_staff", "/login")).toBe("/_staff/login");
    expect(joinPath("/_staff", "/?next=1")).toBe("/_staff?next=1");
  });

  it("refuses paths that would leave the site", () => {
    for (const path of ["login", "//evil.example", "/\\evil.example", "https://evil.example"]) {
      expect(() => joinPath("", path)).toThrow();
    }
  });
});

describe("createUrls: subdomain mode", () => {
  const urls = createUrls({ rootDomain: "Clinics.example", previewPaths: false, secure: true });

  it("builds host-relative section paths and absolute section URLs", () => {
    expect(urls.sectionPath("staff", "/login")).toBe("/login");
    expect(urls.sectionUrl("staff", "/login")).toBe("https://staff.clinics.example/login");
    expect(urls.sectionUrl("admin", "/")).toBe("https://admin.clinics.example");
    expect(urls.sectionUrl("marketing", "/")).toBe("https://clinics.example");
  });

  it("builds clinic website links", () => {
    expect(urls.clinicPath("dentaline", "/ar")).toBe("/ar");
    expect(urls.clinicDisplayHost("dentaline")).toBe("dentaline.clinics.example");
    expect(urls.clinicUrl("dentaline")).toBe("https://dentaline.clinics.example");
    expect(urls.clinicUrl("dentaline", "/en/doctors")).toBe("https://dentaline.clinics.example/en/doctors");
  });
});

describe("createUrls: preview path mode", () => {
  const urls = createUrls({ rootDomain: "mc.vercel.app", previewPaths: true, secure: true });

  it("puts every section under its prefix on one host", () => {
    expect(urls.sectionPath("staff", "/login")).toBe("/_staff/login");
    expect(urls.sectionPath("admin", "/")).toBe("/_admin");
    expect(urls.sectionPath("marketing", "/")).toBe("/");
    expect(urls.sectionUrl("admin", "/login")).toBe("https://mc.vercel.app/_admin/login");
  });

  it("builds clinic website links under /_c/{clinic}", () => {
    expect(urls.clinicPath("dentaline", "/ar")).toBe("/_c/dentaline/ar");
    expect(urls.clinicDisplayHost("dentaline")).toBe("mc.vercel.app/_c/dentaline");
    expect(urls.clinicUrl("dentaline", "/en")).toBe("https://mc.vercel.app/_c/dentaline/en");
  });

  it("uses http outside production", () => {
    const dev = createUrls({ rootDomain: "localhost:3000", previewPaths: true, secure: false });
    expect(dev.clinicUrl("dentaline")).toBe("http://localhost:3000/_c/dentaline");
  });
});
