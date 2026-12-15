import { getLocale, getTranslations } from "next-intl/server";
import { ClinicSettingsForm, type SettingsField } from "@/components/staff/clinic-settings-form";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireClinicAccess } from "@/server/auth/guards";
import { listCurrencies } from "@/server/clinics/services";
import { getClinicSettings, SLOT_STEPS } from "@/server/clinics/settings";
import { clinicUrl } from "@/server/routing/urls";
import { saveClinicSettingsAction } from "../../actions";

const text = (v: string | number | null) => (v === null ? "" : String(v));

export default async function ClinicSettingsPage() {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const [s, currencies] = await Promise.all([getClinicSettings(clinic.id), listCurrencies()]);
  const locale = await getLocale();
  const t = await getTranslations("staff.settings");

  const sections: { key: string; fields: SettingsField[] }[] = [
    {
      key: "profile",
      fields: [
        { name: "nameAr", kind: "line", dir: "rtl", required: true, value: s.nameAr },
        { name: "nameEn", kind: "line", dir: "ltr", value: text(s.nameEn) },
        { name: "taglineAr", kind: "line", dir: "rtl", value: text(s.taglineAr) },
        { name: "taglineEn", kind: "line", dir: "ltr", value: text(s.taglineEn) },
        { name: "aboutAr", kind: "paragraph", dir: "rtl", value: text(s.aboutAr) },
        { name: "aboutEn", kind: "paragraph", dir: "ltr", value: text(s.aboutEn) },
      ],
    },
    {
      key: "contact",
      fields: [
        { name: "phone", kind: "tel", dir: "ltr", hint: t("hints.phone"), value: text(s.phone) },
        { name: "whatsappPhone", kind: "tel", dir: "ltr", hint: t("hints.whatsapp"), value: text(s.whatsappPhone) },
        { name: "addressAr", kind: "line", dir: "rtl", value: text(s.addressAr) },
        { name: "addressEn", kind: "line", dir: "ltr", value: text(s.addressEn) },
        { name: "mapUrl", kind: "url", dir: "ltr", hint: t("hints.mapUrl"), value: text(s.mapUrl) },
        { name: "openingHoursAr", kind: "paragraph", dir: "rtl", value: text(s.openingHoursAr) },
        { name: "openingHoursEn", kind: "paragraph", dir: "ltr", value: text(s.openingHoursEn) },
      ],
    },
    {
      key: "booking",
      fields: [
        {
          name: "defaultLocale",
          kind: "select",
          value: s.defaultLocale,
          options: [
            { value: "ar", label: t("options.ar") },
            { value: "en", label: t("options.en") },
          ],
        },
        {
          name: "currencyCode",
          kind: "select",
          hint: t("hints.currency"),
          value: s.currencyCode,
          options: currencies.map((c) => ({ value: c.code, label: `${locale === "en" ? c.nameEn : c.nameAr} (${c.code})` })),
        },
        {
          name: "slotStepMinutes",
          kind: "select",
          hint: t("hints.slotStep"),
          value: String(s.slotStepMinutes),
          options: SLOT_STEPS.map((m) => ({ value: String(m), label: t("options.minutes", { count: m }) })),
        },
        { name: "minLeadMinutes", kind: "number", dir: "ltr", hint: t("hints.minLead"), value: String(s.minLeadMinutes) },
        { name: "maxAdvanceDays", kind: "number", dir: "ltr", hint: t("hints.maxAdvance"), value: String(s.maxAdvanceDays) },
      ],
    },
    {
      key: "website",
      fields: [
        { name: "statsYears", kind: "number", dir: "ltr", hint: t("hints.stats"), value: text(s.statsYears) },
        { name: "statsPatients", kind: "number", dir: "ltr", hint: t("hints.stats"), value: text(s.statsPatients) },
        { name: "privacyAr", kind: "paragraph", dir: "rtl", hint: t("hints.privacy"), value: text(s.privacyAr) },
        { name: "privacyEn", kind: "paragraph", dir: "ltr", value: text(s.privacyEn) },
      ],
    },
  ];

  return (
    <>
      <PageHeader title={t("title")} />
      <p className="text-muted-foreground">
        {t("intro")}{" "}
        <a href={clinicUrl(clinic.slug)} className="text-link underline-offset-4 hover:underline">
          {t("viewSite")}
        </a>
      </p>
      {sections.map((section) => (
        <Card key={section.key} className="w-full max-w-2xl">
          <CardTitle>{t(`sections.${section.key}.title`)}</CardTitle>
          <CardDescription>{t(`sections.${section.key}.intro`)}</CardDescription>
          <ClinicSettingsForm section={section.key} fields={section.fields} action={saveClinicSettingsAction} />
        </Card>
      ))}
    </>
  );
}
