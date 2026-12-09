import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { LOCALE_COOKIE, isLocale } from "@/i18n/locales";
import { findClinicBySlug } from "@/server/clinics/public";
import { clinicPath } from "@/server/routing/urls";

/** A clinic's bare address: go to the remembered language, else the clinic's default language. */
export default async function ClinicRoot({ params }: PageProps<"/c/[clinic]">) {
  const { clinic: slug } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic) notFound();
  const remembered = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(remembered) ? remembered : clinic.defaultLocale;
  redirect(clinicPath(clinic.slug, `/${locale}`));
}
