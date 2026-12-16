import { findClinicBySlug } from "@/server/clinics/public";
import { clinicSitemapXml } from "@/server/seo/site-files";

/** The clinic website's sitemap: every page in both languages, with hreflang links. */
export async function GET(_request: Request, ctx: RouteContext<"/c/[clinic]/sitemap.xml">) {
  const { clinic: slug } = await ctx.params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic) return new Response("Not found", { status: 404 });
  return new Response(await clinicSitemapXml(clinic), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=3600" },
  });
}
