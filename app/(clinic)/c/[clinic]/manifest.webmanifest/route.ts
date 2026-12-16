import { findClinicBySlug } from "@/server/clinics/public";
import { clinicManifest } from "@/server/seo/site-files";

/** The web app manifest, so a visitor can add the clinic's website to their phone's home screen. */
export async function GET(_request: Request, ctx: RouteContext<"/c/[clinic]/manifest.webmanifest">) {
  const { clinic: slug } = await ctx.params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || clinic.status !== "active") return new Response("Not found", { status: 404 });
  return Response.json(clinicManifest(clinic), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" },
  });
}
