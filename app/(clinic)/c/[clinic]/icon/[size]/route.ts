import { findClinicBySlug } from "@/server/clinics/public";
import { clinicIconPng } from "@/server/seo/icon";
import { isIconSize } from "@/server/seo/site-files";

/** A home-screen icon in the clinic's colours (`/icon/180`, `/icon/192`, `/icon/512`). */
export async function GET(_request: Request, ctx: RouteContext<"/c/[clinic]/icon/[size]">) {
  const { clinic: slug, size: raw } = await ctx.params;
  const size = Number(raw);
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !/^\d+$/.test(raw) || !isIconSize(size)) return new Response("Not found", { status: 404 });
  const png = await clinicIconPng(clinic, size);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
