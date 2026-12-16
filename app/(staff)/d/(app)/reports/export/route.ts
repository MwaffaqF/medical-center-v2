import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { percent, summaryRanges } from "@/lib/cash";
import { localized } from "@/lib/localized";
import { requireClinicAccess } from "@/server/auth/guards";
import { csvAmount, csvFileName, toCsv } from "@/server/cash/csv";
import { clinicCurrency } from "@/server/cash/currency";
import { CashError } from "@/server/cash/errors";
import { appointmentsSummary, type StatusCounts } from "@/server/cash/summary";
import { clinicNow } from "@/server/reception/appointments";

/** The appointments summary as a CSV file: one row per group (all, status, doctor, specialty, type, source). */
export async function GET(request: Request) {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const query = new URL(request.url).searchParams;
  const fallback = summaryRanges(clinicNow(clinic.timeZone).date).thisMonth;
  const from = query.get("from") || fallback.from;
  const to = query.get("to") || fallback.to;
  let summary;
  try {
    summary = await appointmentsSummary(clinic.id, from, to, clinic.timeZone);
  } catch (error) {
    if (error instanceof CashError) return new Response(error.code, { status: 400 });
    throw error;
  }
  const currency = await clinicCurrency(clinic.id, clinic.currencyCode);
  const t = await getTranslations("cash.summary");
  const tr = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;
  const name = (nameAr: string | null, nameEn: string | null, fallbackName: string) => (nameAr ? localized(locale, nameAr, nameEn) : fallbackName);

  const header = [
    t("csv.from"),
    t("csv.to"),
    t("csv.group"),
    t("col.name"),
    t("col.total"),
    t("col.completed"),
    t("col.noShow"),
    t("col.cancelled"),
    t("col.noShowRate"),
    t("col.cash"),
    (await getTranslations("cash.csv"))("currency"),
  ];
  const line = (group: string, label: string, total: number, counts: StatusCounts | null, rate: number | null | undefined, cash: number | null) => [
    from,
    to,
    group,
    label,
    total,
    counts?.completed ?? null,
    counts?.no_show ?? null,
    counts?.cancelled ?? null,
    rate === undefined ? null : percent(rate),
    cash === null ? null : csvAmount(cash, currency.decimals),
    cash === null ? null : currency.code,
  ];
  const rows = [
    line(t("csv.allAppointments"), t("csv.allAppointments"), summary.total, summary.counts, summary.noShowRate, summary.cash),
    ...(["pending", "confirmed", "checked_in", "completed", "no_show", "cancelled"] as const).map((s) => line(t("byStatus"), tr(`status.${s}`), summary.counts[s], null, undefined, null)),
    ...summary.byDoctor.map((r) => line(t("byDoctor"), name(r.nameAr, r.nameEn, t("unknownDoctor")), r.total, r.counts, r.noShowRate, r.cash)),
    ...summary.bySpecialty.map((r) => line(t("bySpecialty"), name(r.nameAr, r.nameEn, t("noSpecialty")), r.total, r.counts, r.noShowRate, r.cash)),
    ...summary.byType.map((r) => line(t("byType"), tb(r.key), r.total, r.counts, undefined, null)),
    ...summary.bySource.map((r) => line(t("bySource"), tr(`source.${r.key}`), r.total, r.counts, undefined, null)),
  ];
  return new Response(toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName("appointments", from, to)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
