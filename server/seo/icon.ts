import "server-only";
import sharp from "sharp";
import type { PublicClinic } from "@/server/clinics/public";
import { LOCAL_UPLOAD_ROUTE, isClinicImageUrl, readLocalObject } from "@/server/storage/storage";
import { clinicAppColors, type IconSize } from "./site-files";

/** The clinic's logo from our own storage, or null (never fetched from anywhere else). */
async function loadLogo(clinic: Pick<PublicClinic, "id" | "logoUrl">): Promise<Buffer | null> {
  const url = clinic.logoUrl;
  if (!url || !isClinicImageUrl(url, clinic.id)) return null;
  try {
    if (url.startsWith(LOCAL_UPLOAD_ROUTE)) return await readLocalObject(url.slice(LOCAL_UPLOAD_ROUTE.length));
    if (!url.startsWith("https://")) return null;
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** The website's arch (the clinic's signature shape), drawn inside the icon's safe zone. */
function archSvg(size: number, fill: string, mark: string): string {
  // Coordinates on a 100×100 grid; the mark stays inside the central 60% that every mask keeps.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
<rect width="100" height="100" fill="${fill}"/>
<path d="M30 74V48a20 20 0 0 1 40 0v26z" fill="none" stroke="${mark}" stroke-width="6" stroke-linejoin="round"/>
<path d="M41 74V54a9 9 0 0 1 18 0v20" fill="${mark}" fill-opacity="0.35"/>
</svg>`;
}

/**
 * A square PNG home-screen icon in the clinic's colours: the logo on the clinic's light page colour
 * when it has one, otherwise the arch in the clinic's band colour. Full-bleed, so the same picture
 * works as a maskable icon.
 */
export async function clinicIconPng(clinic: Pick<PublicClinic, "id" | "logoUrl" | "brandPrimary" | "brandSecondary">, size: IconSize): Promise<Buffer> {
  const { light } = clinicAppColors(clinic);
  const logo = await loadLogo(clinic);
  if (logo) {
    try {
      const inner = Math.round(size * 0.58);
      const fitted = await sharp(logo).resize(inner, inner, { fit: "inside" }).png().toBuffer();
      return await sharp({ create: { width: size, height: size, channels: 4, background: light.background } })
        .composite([{ input: fitted, gravity: "center" }])
        .png()
        .toBuffer();
    } catch {
      // An unreadable logo falls back to the arch.
    }
  }
  return sharp(Buffer.from(archSvg(size, light.band, light.bandForeground))).png().toBuffer();
}
