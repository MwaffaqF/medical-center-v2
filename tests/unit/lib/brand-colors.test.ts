import { describe, expect, it } from "vitest";
import { BRAND_PRESETS, SECONDARY_PRESETS, clinicBrandCss, contrast, deriveClinicPalette, normalizeHex } from "@/lib/brand-colors";


/** A spread of colours, including the hard ones: very pale, very bright, grey, black, white. */
function sampleColours(): string[] {
  const out: string[] = ["#FFFFFF", "#000000", "#FFFF00", "#00FFFF", "#9AB5C8", "#565656", "#F5F5DC", "#111111", ...BRAND_PRESETS, ...SECONDARY_PRESETS];
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) out.push(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase());
  return out;
}

describe("deriveClinicPalette", () => {
  it("keeps every text pair readable (4.5:1) and buttons visible (3:1) in both modes", () => {
    for (const colour of sampleColours()) {
      for (const [mode, t] of Object.entries(deriveClinicPalette(colour, colour))) {
        const at = (what: string) => `${colour} ${mode} ${what}`;
        expect(contrast(t.accent, t.accentForeground), at("button text")).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.accent, t.background), at("button on page")).toBeGreaterThanOrEqual(3);
        expect(contrast(t.accent, t.card), at("button on card")).toBeGreaterThanOrEqual(3);
        for (const fill of [t.background, t.card, t.muted, t.wash]) {
          expect(contrast(t.link, fill), at(`link on ${fill}`)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(t.mutedForeground, fill), at(`quiet text on ${fill}`)).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(t.washForeground, t.wash), at("heading on wash")).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.softForeground, t.soft), at("chip text")).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.bandForeground, t.band), at("text on band")).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.primary, t.primaryForeground), at("ink")).toBeGreaterThanOrEqual(4.5);
        const body = mode === "light" ? "#0F172A" : "#F1F5F9";
        for (const fill of [t.background, t.card, t.muted, t.wash]) expect(contrast(body, fill), at(`body text on ${fill}`)).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it("never paints a bright block in dark mode", () => {
    for (const colour of sampleColours()) {
      const { dark } = deriveClinicPalette(colour, colour);
      for (const fill of [dark.background, dark.card, dark.wash, dark.band, dark.soft]) expect(contrast(fill, "#000000"), `${colour} ${fill}`).toBeLessThan(2.5);
    }
  });

  it("keeps a colour that already reads well as chosen", () => {
    expect(deriveClinicPalette("#0F766E").light.accent).toBe("#0F766E");
    expect(deriveClinicPalette("#1E3A5F", "#1E293B").light.primary).toBe("#1E293B");
  });
});

describe("normalizeHex", () => {
  it("accepts #RRGGBB, RRGGBB and #RGB, and refuses anything else", () => {
    expect(normalizeHex("#9ab5c8")).toBe("#9AB5C8");
    expect(normalizeHex("9ab5c8")).toBe("#9AB5C8");
    expect(normalizeHex(" #abc ")).toBe("#AABBCC");
    for (const bad of ["", "red", "#12345", "#1234567", "#GGGGGG", "url(x)", "#fff;}body{"]) expect(normalizeHex(bad), bad).toBeNull();
  });
});

describe("clinicBrandCss", () => {
  it("is empty without colours and only holds colour tokens otherwise", () => {
    expect(clinicBrandCss(null, null)).toBeNull();
    const css = clinicBrandCss("#9AB5C8", "#565656")!;
    expect(css).toMatch(/^:root:not\(\.dark\)\{--background:#[0-9A-F]{6};/);
    expect(css).toContain(":root.dark{");
    expect(css).not.toMatch(/[<>"'\\/]/);
  });

  it("never passes typed text into the style sheet", () => {
    expect(clinicBrandCss("</style><script>", "x;}body{display:none")).not.toMatch(/script|display/);
  });
});
