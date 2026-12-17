import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Layouts do not protect a page's data, so every page guards itself.
function pagesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pagesUnder(full);
    return entry.name === "page.tsx" ? [full] : [];
  });
}

const root = path.resolve(__dirname, "../..");
const rel = (file: string) => path.relative(root, file).split(path.sep).join("/");

/** Pages outside (app) and what makes each one safe. */
const OPEN_PAGES: Record<string, RegExp> = {
  "app/(admin)/a/login/page.tsx": /<SignInPage section="admin"/,
  "app/(staff)/d/login/page.tsx": /<SignInPage section="staff"/,
  "app/(admin)/a/change-password/page.tsx": /<ChangePasswordPage section="admin"/,
  "app/(staff)/d/change-password/page.tsx": /<ChangePasswordPage section="staff"/,
  "app/(admin)/a/two-factor/page.tsx": /await requireUser\("admin", \{ allowPendingTwoFactor: true \}\)/,
  "app/(staff)/d/unavailable/page.tsx": /await requireUser\("staff"\)/,
};

describe("console and dashboard pages guard themselves", () => {
  const cases: [string, string, RegExp][] = [
    ["app/(admin)/a", "app/(admin)/a/(app)/", /await requirePlatformRole\("admin"\)/],
    ["app/(staff)/d", "app/(staff)/d/(app)/", /await requireClinicAccess\(/],
  ];
  for (const [dir, protectedDir, guard] of cases) {
    const pages = pagesUnder(path.join(root, dir)).map(rel);
    it(`finds protected pages under ${protectedDir}`, () => expect(pages.some((p) => p.startsWith(protectedDir))).toBe(true));
    for (const page of pages) {
      it(`${page} is guarded`, () => {
        const source = readFileSync(path.join(root, page), "utf8");
        if (page.startsWith(protectedDir)) expect(source).toMatch(guard);
        else {
          expect(OPEN_PAGES[page], `${page} is outside ${protectedDir}; guard it or list it in OPEN_PAGES`).toBeDefined();
          expect(source).toMatch(OPEN_PAGES[page]);
        }
      });
    }
  }

  it("the shared screens call their guards", () => {
    expect(readFileSync(path.join(root, "components/auth/change-password-page.tsx"), "utf8")).toMatch(
      /await requireUser\(section, \{ allowMustChange: true \}\)/,
    );
  });
});
