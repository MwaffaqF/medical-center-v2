import { getLocale, getTranslations } from "next-intl/server";
import { localized } from "@/lib/localized";
import { isValidDate } from "@/lib/time";
import { requireClinicAccess } from "@/server/auth/guards";
import { csvAmount, csvFileName, toCsv } from "@/server/cash/csv";
import { clinicCurrency } from "@/server/cash/currency";
import { cashDayReport } from "@/server/cash/report";
import { clinicNow } from "@/server/reception/appointments";
import type { Locale } from "@/i18n/locales";

/** The daily cash report as a CSV file (same rows the page shows to this viewer). */
export async function GET(request: Request) {
  const { user, clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const asked = new URL(request.url).searchParams.get("date") ?? "";
  const date = isValidDate(asked) ? asked : clinicNow(clinic.timeZone).date;
  const viewer = { userId: user.id, role: member.role === "manager" ? ("manager" as const) : ("receptionist" as const) };
  const [report, currency] = await Promise.all([cashDayReport(clinic.id, date, viewer, clinic.timeZone), clinicCurrency(clinic.id, clinic.currencyCode)]);
  const t = await getTranslations("cash");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;

  const header = [
    t("csv.date"),
    t("col.time"),
    t("col.reference"),
    t("col.patient"),
    t("col.doctor"),
    t("col.type"),
    t("col.amount"),
    t("csv.currency"),
    t("col.receivedBy"),
    t("col.note"),
    t("csv.status"),
    t("csv.voidReason"),
  ];
  const rows = report.payments.map((p) => [
    date,
    p.time,
    p.referenceCode,
    p.patientName,
    localized(locale, p.doctor.nameAr, p.doctor.nameEn),
    tb(p.bookingType),
    csvAmount(p.amount, currency.decimals),
    currency.code,
    p.receivedByName ?? t("day.unknownStaff"),
    p.note,
    p.voided ? t("csv.voided") : t("csv.valid"),
    p.voidReason,
  ]);
  return new Response(toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName("cash", date)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
