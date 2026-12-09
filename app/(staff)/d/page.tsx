import { getTranslations } from "next-intl/server";
import { SectionShell } from "@/components/section-shell";

// Placeholder until sign-in (Plan 1, Slice 3). Public on purpose: it shows no data.
export default async function StaffHome() {
  const t = await getTranslations("staff");
  return (
    <SectionShell title={t("title")}>
      <h1 className="text-2xl">{t("title")}</h1>
      <p className="text-muted-foreground">{t("comingSoon")}</p>
    </SectionShell>
  );
}
