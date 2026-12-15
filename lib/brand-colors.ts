/**
 * A clinic's brand colours, made safe to read (WCAG contrast), for light and dark mode.
 * Adapted from Matjari's colour engine. From the two colours it builds the whole page palette:
 * neutrals tinted with the brand hue, a soft section wash, a strong brand band, chips, the action
 * colour (buttons, links, focus ring) and the ink colour (filled secondary parts).
 */

export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** Quick choices in the colour picker (any colour can still be typed). */
export const BRAND_PRESETS = ["#0F766E", "#1E3A5F", "#2563EB", "#9AB5C8", "#7C3AED", "#BE185D", "#B45309", "#15803D"] as const;
export const SECONDARY_PRESETS = ["#1E293B", "#565656", "#334155", "#3F3F46", "#1F2937", "#44403C"] as const;

/** Page colours from app/globals.css that the brand colours must read against. */
const LIGHT_CARD = "#FFFFFF";
const LIGHT_TEXT = "#FFFFFF";
const DARK_TEXT = "#0F172A";
/** Body text in dark mode (app/globals.css). */
const DARK_FOREGROUND = "#F1F5F9";

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours (1–21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHsl([r, g, b]: Rgb): Rgb {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]: Rgb): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p: number, q: number, t: number) => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}

function shiftLightness(hex: string, delta: number): string {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([h, s, Math.min(1, Math.max(0, l + delta))]));
}

/** Same hue, with saturation capped and lightness set (0–1). */
function tone(hex: string, lightness: number, maxSaturation: number): string {
  const [h, s] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([h, Math.min(s, maxSaturation), lightness]));
}

/** White or near-black, whichever reads better on `fill`. */
export function bestText(fill: string): string {
  return contrast(fill, LIGHT_TEXT) >= contrast(fill, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/** Moves the lightness step by step until `ok` holds (or the colour reaches black or white). */
function adjust(hex: string, step: number, ok: (c: string) => boolean): string {
  let c = hex;
  for (let i = 0; i < 60 && !ok(c); i++) c = shiftLightness(c, step);
  return c;
}

export type BrandTokens = {
  /** Page neutrals, tinted with the brand hue. */
  background: string;
  card: string;
  muted: string;
  mutedForeground: string;
  border: string;
  /** A soft section wash and the heading ink that reads on it. */
  wash: string;
  washForeground: string;
  /** A strong full-width band of the brand colour, and the text on it. */
  band: string;
  bandForeground: string;
  /** Chips and badges: a light tint with deep text (dark mode: a deep tint with light text). */
  soft: string;
  softForeground: string;
  /** Buttons and other main actions, and the text on them. */
  accent: string;
  accentForeground: string;
  /** Links and the keyboard focus ring (text on the page). */
  link: string;
  /** Ink: filled secondary parts, and the text on them. */
  primary: string;
  primaryHover: string;
  primaryForeground: string;
};

export type ClinicPalette = { light: BrandTokens; dark: BrandTokens };

/** Normalises a typed colour to #RRGGBB, or null when it is not one. */
export function normalizeHex(value: string): string | null {
  const v = value.trim();
  const full = /^#?[0-9A-Fa-f]{6}$/.test(v) ? v.replace(/^#?/, "#") : /^#?[0-9A-Fa-f]{3}$/.test(v) ? `#${v.replace("#", "").replace(/./g, "$&$&")}` : null;
  return full ? full.toUpperCase() : null;
}

/**
 * The clinic's colours for both modes. Light mode keeps the chosen colour where it reads, else
 * deepens it; dark mode never paints bright blocks on a dark page: actions become a softer, lighter
 * tint of the same hue with dark text, and the ink becomes a deep shade with light text.
 * Every text pair reaches 4.5:1, and buttons stand out from the page by at least 3:1.
 */
export function deriveClinicPalette(primaryInput: string, secondaryInput?: string | null): ClinicPalette {
  const brand = normalizeHex(primaryInput) ?? "#0F766E";
  const ink = (secondaryInput && normalizeHex(secondaryInput)) || "#1E293B";
  const [, brandSat] = rgbToHsl(hexToRgb(brand));
  const [, inkSat] = rgbToHsl(hexToRgb(ink));
  const readsOn = (c: string, ...fills: string[]) => fills.every((f) => contrast(c, f) >= 4.5);

  // Light mode: near-white neutrals with a breath of the brand hue.
  const lBackground = tone(brand, 0.982, Math.min(brandSat, 0.35));
  const lCard = LIGHT_CARD;
  const lMuted = tone(brand, 0.952, Math.min(brandSat, 0.3));
  const lBorder = tone(brand, 0.89, Math.min(brandSat, 0.22));
  const lWash = tone(brand, 0.935, Math.min(brandSat, 0.45));
  const lSoft = tone(brand, 0.895, Math.min(brandSat, 0.55));
  const lMutedFg = adjust(tone(brand, 0.38, Math.min(brandSat, 0.18)), -0.02, (c) => readsOn(c, lBackground, lMuted, lWash, lCard));
  const lWashFg = adjust(tone(brand, 0.22, Math.min(brandSat, 0.55)), -0.02, (c) => readsOn(c, lWash, lSoft, lBackground));
  const lBand = adjust(tone(brand, 0.3, Math.min(brandSat, 0.6)), -0.02, (c) => contrast(c, LIGHT_TEXT) >= 4.5);
  const lAccent = adjust(brand, -0.03, (c) => contrast(c, bestText(c)) >= 4.5 && contrast(c, lBackground) >= 3 && contrast(c, lCard) >= 3);
  const lLink = adjust(brand, -0.03, (c) => readsOn(c, lCard, lBackground, lMuted, lWash));
  const lInk = adjust(ink, -0.03, (c) => contrast(c, bestText(c)) >= 4.5);
  const lInkHover = shiftLightness(lInk, bestText(lInk) === LIGHT_TEXT ? -0.06 : 0.06);

  // Dark mode: deep navy-like neutrals carrying the hue; colour appears as soft tints, never bright blocks.
  const dBackground = tone(brand, 0.075, Math.min(brandSat, 0.45));
  const dCard = tone(brand, 0.105, Math.min(brandSat, 0.4));
  const dMuted = tone(brand, 0.14, Math.min(brandSat, 0.35));
  const dBorder = tone(brand, 0.22, Math.min(brandSat, 0.3));
  const dWash = tone(brand, 0.13, Math.min(brandSat, 0.45));
  const dSoft = tone(brand, 0.2, Math.min(brandSat, 0.5));
  const dMutedFg = adjust(tone(brand, 0.72, Math.min(brandSat, 0.2)), 0.02, (c) => readsOn(c, dBackground, dCard, dMuted, dWash));
  const dWashFg = adjust(tone(brand, 0.82, Math.min(brandSat, 0.5)), 0.02, (c) => readsOn(c, dWash, dSoft, dBackground));
  const dBand = tone(brand, 0.17, Math.min(brandSat, 0.5));
  const dAccent = adjust(tone(brand, 0.66, Math.min(brandSat, 0.65)), 0.03, (c) => contrast(c, dBackground) >= 4.5 && contrast(c, dCard) >= 3 && contrast(c, bestText(c)) >= 4.5);
  const dLink = adjust(tone(brand, 0.7, Math.min(brandSat, 0.7)), 0.03, (c) => readsOn(c, dCard, dBackground, dMuted, dWash));
  const dInk = adjust(tone(ink, 0.2, Math.min(inkSat, 0.4)), -0.02, (c) => contrast(c, DARK_FOREGROUND) >= 4.5);
  const dInkHover = shiftLightness(dInk, 0.05);

  return {
    light: {
      background: lBackground,
      card: lCard,
      muted: lMuted,
      mutedForeground: lMutedFg,
      border: lBorder,
      wash: lWash,
      washForeground: lWashFg,
      band: lBand,
      bandForeground: LIGHT_TEXT,
      soft: lSoft,
      softForeground: lWashFg,
      accent: lAccent,
      accentForeground: bestText(lAccent),
      link: lLink,
      primary: lInk,
      primaryHover: lInkHover,
      primaryForeground: bestText(lInk),
    },
    dark: {
      background: dBackground,
      card: dCard,
      muted: dMuted,
      mutedForeground: dMutedFg,
      border: dBorder,
      wash: dWash,
      washForeground: dWashFg,
      band: dBand,
      bandForeground: DARK_FOREGROUND,
      soft: dSoft,
      softForeground: dWashFg,
      accent: dAccent,
      accentForeground: bestText(dAccent),
      link: dLink,
      primary: dInk,
      primaryHover: dInkHover,
      primaryForeground: DARK_FOREGROUND,
    },
  };
}

function block(t: BrandTokens): string {
  return [
    `--background:${t.background}`,
    `--card:${t.card}`,
    `--popover:${t.card}`,
    `--muted:${t.muted}`,
    `--secondary:${t.muted}`,
    `--muted-foreground:${t.mutedForeground}`,
    `--border:${t.border}`,
    `--wash:${t.wash}`,
    `--wash-foreground:${t.washForeground}`,
    `--band:${t.band}`,
    `--band-foreground:${t.bandForeground}`,
    `--soft:${t.soft}`,
    `--soft-foreground:${t.softForeground}`,
    `--accent:${t.accent}`,
    `--accent-foreground:${t.accentForeground}`,
    `--link:${t.link}`,
    `--ring:${t.link}`,
    `--primary:${t.primary}`,
    `--primary-hover:${t.primaryHover}`,
    `--primary-foreground:${t.primaryForeground}`,
  ].join(";");
}

/**
 * CSS that swaps the platform's brand tokens for the clinic's. Every value is a #RRGGBB built by
 * this file, so nothing typed by a person ever reaches the style sheet as text.
 */
export function clinicBrandCss(primary: string | null, secondary: string | null): string | null {
  if (!primary && !secondary) return null;
  const palette = deriveClinicPalette(primary ?? "#0F766E", secondary);
  const css = `:root:not(.dark){${block(palette.light)}}:root.dark{${block(palette.dark)}}`;
  if (!/^[:a-z().{}\-;#0-9A-F]+$/.test(css)) throw new Error("clinicBrandCss: unexpected output");
  return css;
}
