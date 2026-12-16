import { getTranslations } from "next-intl/server";
import { TemplateEditor } from "@/components/staff/template-editor";
import { Card, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app-shell/page-header";
import { formatMoney } from "@/lib/money";
import { PLACEHOLDERS, type Placeholder } from "@/lib/message-templates";
import { requireClinicAccess } from "@/server/auth/guards";
import { listDoctors } from "@/server/clinics/doctors";
import { findClinicBySlug } from "@/server/clinics/public";
import { listTemplates } from "@/server/clinics/templates";
import { resetTemplateAction, saveTemplateAction } from "../../actions";

export default async function MessagesPage() {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const [templates, doctors, site] = await Promise.all([listTemplates(clinic.id), listDoctors(clinic.id), findClinicBySlug(clinic.slug)]);
  const t = await getTranslations("staff.messages");
  const [ar, en] = await Promise.all([getTranslations({ locale: "ar", namespace: "staff.messages.samples" }), getTranslations({ locale: "en", namespace: "staff.messages.samples" })]);

  // The preview uses this clinic's real names where it has them.
  const doctor = doctors.find((d) => d.isActive) ?? doctors[0];
  const specialty = doctor?.specialties[0];
  const sample = (lang: "ar" | "en", s: typeof ar): Partial<Record<Placeholder, string>> => {
    const pick = (a: string | null | undefined, e: string | null | undefined) => (lang === "en" ? e || a : a || e) ?? "";
    return {
      patient_name: s("patient_name"),
      doctor_name: doctor ? pick(doctor.nameAr, doctor.nameEn) : lang === "ar" ? "د. رامي" : "Dr. Rami",
      specialty: specialty ? pick(specialty.nameAr, specialty.nameEn) : "",
      booking_type: s("booking_type"),
      date: s("date"),
      time: s("time"),
      price: site ? formatMoney(site.currency.decimals === 0 ? 1500 : 2500, site.currency, lang) : "",
      reference: s("reference"),
      center_name: pick(site?.nameAr, site?.nameEn),
      center_address: pick(site?.addressAr, site?.addressEn),
      map_url: site?.mapUrl ?? "",
    };
  };
  const samples = { ar: sample("ar", ar), en: sample("en", en) };

  return (
    <>
      <PageHeader title={t("title")} description={t("intro")} />
      <details className="w-full max-w-5xl rounded-lg border bg-card p-4">
        <summary className="cursor-pointer font-medium">{t("placeholdersTitle")}</summary>
        <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2" data-testid="template-placeholders">
          {PLACEHOLDERS.map((name) => (
            <div key={name} className="flex flex-wrap items-baseline gap-2">
              <dt>
                <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 text-sm">{`{${name}}`}</code>
              </dt>
              <dd className="text-sm text-muted-foreground">{t(`placeholders.${name}`)}</dd>
            </div>
          ))}
        </dl>
      </details>
      {templates.map((tpl) => (
        <Card key={tpl.key} className="w-full max-w-5xl">
          <CardTitle className="flex flex-wrap items-center gap-2">
            {t(`keys.${tpl.key}`)}
            {!tpl.isDefault ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">{t("edited")}</span> : null}
          </CardTitle>
          <TemplateEditor
            templateKey={tpl.key}
            bodyAr={tpl.bodyAr}
            bodyEn={tpl.bodyEn}
            isDefault={tpl.isDefault}
            samples={samples}
            save={saveTemplateAction}
            reset={resetTemplateAction}
          />
        </Card>
      ))}
    </>
  );
}
