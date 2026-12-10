import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { requireClinicAccess } from "@/server/auth/guards";

export default async function DashboardHome() {
  const { user, clinic, member } = await requireClinicAccess();
  const t = await getTranslations("staff");
  const locale = (await getLocale()) as Locale;
  return (
    <>
      <h1 className="text-2xl">{t("welcome", { name: user.name })}</h1>
      <p data-testid="current-clinic">{t("roleIn", { role: t(`role.${member.role}`), clinic: localized(locale, clinic.nameAr, clinic.nameEn) })}</p>
      <p className="text-muted-foreground">{t("homeBody")}</p>
    </>
  );
}
