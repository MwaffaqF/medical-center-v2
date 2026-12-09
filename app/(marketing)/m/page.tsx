import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SectionShell } from "@/components/section-shell";

// Hidden from search engines until the platform's name is chosen (design §16, Q3).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function MarketingPage() {
  const t = await getTranslations();
  return (
    <SectionShell title={t("common.platformName")}>
      <h1 className="text-3xl">{t("marketing.title")}</h1>
      <p className="text-muted-foreground">{t("marketing.comingSoon")}</p>
    </SectionShell>
  );
}
