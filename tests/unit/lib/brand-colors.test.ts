import { describe, expect, it } from "vitest";
import { BRAND_PRESETS, SECONDARY_PRESETS, clinicBrandCss, contrast, deriveClinicPalette, normalizeHex } from "@/lib/brand-colors";

const LIGHT_PAGE = "#F8FAFC";
const DARK_PAGE = "#0B1120";
const DARK_CARD = "#111A2C";

/** A spread of colours, including the hard ones: very pale, very bright, grey, black, white. */
function sampleColours(): string[] {
  const out: string[] = ["#FFFFFF", "#000000", "#FFFF00", "#00FFFF", "#9AB5C8", "#565656", "#F5F5DC", "#111111", ...BRAND_PRESETS, ...SECONDARY_PRESETS];
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) out.push(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase());
  return out;
}

describe("deriveClinicPalette", () => {
  it("keeps every text pair readable (4.5:1) and buttons visible (3:1) in both modes", () => {
    for (const colour of sampleColours()) {
      const { light, dark } = deriveClinicPalette(colour, colour);
      expect(contrast(light.accent, light.accentForeground), `${colour} light button text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light.accent, LIGHT_PAGE), `${colour} light button on page`).toBeGreaterThanOrEqual(3);
      expect(contrast(light.link, "#FFFFFF"), `${colour} light link on card`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light.link, LIGHT_PAGE), `${colour} light link on page`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light.primary, light.primaryForeground), `${colour} light ink`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark.accent, dark.accentForeground), `${colour} dark button text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark.accent, DARK_PAGE), `${colour} dark button on page`).toBeGreaterThanOrEqual(3);
      expect(contrast(dark.link, DARK_CARD), `${colour} dark link on card`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark.primary, dark.primaryForeground), `${colour} dark ink`).toBeGreaterThanOrEqual(4.5);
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
    expect(css).toMatch(/^:root:not\(\.dark\)\{--accent:#[0-9A-F]{6};/);
    expect(css).toContain(":root.dark{");
    expect(css).not.toMatch(/[<>"'\\/]/);
  });

  it("never passes typed text into the style sheet", () => {
    expect(clinicBrandCss("</style><script>", "x;}body{display:none")).not.toMatch(/script|display/);
  });
});
