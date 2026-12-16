import { findClinicBySlug } from "@/server/clinics/public";
import { clinicRobotsTxt } from "@/server/seo/site-files";

/** robots.txt for a clinic website: open, with the sitemap's address (closed while suspended). */
export async function GET(_request: Request, ctx: RouteContext<"/c/[clinic]/robots.txt">) {
  const { clinic: slug } = await ctx.params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic) return new Response("Not found", { status: 404 });
  return new Response(clinicRobotsTxt(clinic), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" },
  });
}
