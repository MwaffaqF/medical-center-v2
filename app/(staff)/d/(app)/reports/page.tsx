import { Banknote, CalendarCheck, CalendarDays, Download, UserX } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { PrintButton } from "@/components/cash/day-actions";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/locales";
import { percent, summaryRanges } from "@/lib/cash";
import type { ErrorKey } from "@/lib/form-state";
import { localized } from "@/lib/localized";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { requireClinicAccess } from "@/server/auth/guards";
import { clinicCurrency } from "@/server/cash/currency";
import { CashError } from "@/server/cash/errors";
import { SUMMARY_STATUSES, appointmentsSummary, type AppointmentsSummary, type SummaryRow } from "@/server/cash/summary";
import { clinicNow } from "@/server/reception/appointments";
import { sectionPath } from "@/server/routing/urls";

const PRINT_CSS = `@media print {
  body * { visibility: hidden; }
  [data-print-area], [data-print-area] * { visibility: visible; }
  [data-print-area] { position: absolute; inset: 0 auto auto 0; width: 100%; }
}`;

export default async function ReportsPage({ searchParams }: PageProps<"/d/reports">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager"] });
  const params = await searchParams;
  const t = await getTranslations("cash.summary");
  const tr = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;

  const today = clinicNow(clinic.timeZone).date;
  const ranges = summaryRanges(today);
  const from = typeof params.from === "string" && params.from ? params.from : ranges.thisMonth.from;
  const to = typeof params.to === "string" && params.to ? params.to : ranges.thisMonth.to;
  let summary: AppointmentsSummary | null = null;
  let error: ErrorKey | undefined;
  try {
    summary = await appointmentsSummary(clinic.id, from, to, clinic.timeZone);
  } catch (e) {
    if (!(e instanceof CashError)) throw e;
    error = e.code;
  }
  const currency = await clinicCurrency(clinic.id, clinic.currencyCode);
  const money = (minor: number) => formatMoney(minor, currency, locale);
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dayFormat = new Intl.DateTimeFormat(tag, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const day = (d: string) => dayFormat.format(new Date(`${d}T12:00:00Z`));
  const reportsPath = sectionPath("staff", "/reports");
  const rangeHref = (r: { from: string; to: string }) => `${reportsPath}?from=${r.from}&to=${r.to}`;
  const name = (r: SummaryRow, fallback: string) => (r.nameAr ? localized(locale, r.nameAr, r.nameEn) : fallback);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <PageHeader title={t("title")} description={t("intro")} />

      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap gap-2">
          {(["today", "last7", "thisMonth", "lastMonth"] as const).map((key) => {
            const r = ranges[key];
            const active = r.from === from && r.to === to;
            return (
              <Button key={key} asChild variant={active ? "secondary" : "outline"}>
                <Link href={rangeHref(r)} aria-current={active ? "true" : undefined}>
                  {t(key)}
                </Link>
              </Button>
            );
          })}
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <form action={reportsPath} method="get" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t("from")}
              <Input type="date" name="from" defaultValue={from} className="w-auto" data-testid="summary-from" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t("to")}
              <Input type="date" name="to" defaultValue={to} className="w-auto" data-testid="summary-to" />
            </label>
            <Button type="submit" variant="outline">
              {t("show")}
            </Button>
          </form>
          {summary ? (
            <div className="flex flex-wrap gap-2">
              <PrintButton />
              <Button asChild variant="outline">
                <a href={`${reportsPath}/export?from=${from}&to=${to}`} download data-testid="summary-csv">
                  <Download aria-hidden />
                  {(await getTranslations("cash.day"))("csv")}
                </a>
              </Button>
            </div>
          ) : null}
        </div>
        <FormError error={error} />
      </div>

      {summary ? (
        <div data-print-area className="flex flex-col gap-5">
          <h2 className="text-lg font-medium" data-testid="summary-range">
            {t("range", { from: day(summary.from), to: day(summary.to) })}
          </h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure icon={CalendarDays} label={t("appointments")} value={String(summary.total)} testId="summary-total" />
            <Figure icon={CalendarCheck} label={t("completed")} value={String(summary.counts.completed)} testId="summary-completed" />
            <Figure icon={UserX} label={t("noShowRate")} value={percent(summary.noShowRate) ?? t("none")} help={t("noShowHelp")} testId="summary-no-show-rate" />
            <Figure icon={Banknote} label={t("cash")} value={money(summary.cash)} testId="summary-cash" />
          </div>

          {summary.total === 0 ? (
            <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground" data-testid="summary-empty">
              {t("empty")}
            </p>
          ) : (
            <>
              <Card title={t("byStatus")} testId="summary-by-status">
                <table className="w-full text-sm">
                  <tbody>
                    {SUMMARY_STATUSES.map((s) => (
                      <tr key={s} className="border-b last:border-0" data-testid={`summary-status-${s}`}>
                        <th scope="row" className="py-2 pe-3 text-start font-normal">{tr(`status.${s}`)}</th>
                        <td className="py-2 text-end font-medium tabular-nums">{summary.counts[s]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>

              <Card title={t("byDoctor")} testId="summary-by-doctor">
                <BreakdownTable rows={summary.byDoctor.map((r) => ({ ...r, label: name(r, t("unknownDoctor")) }))} money={money} labels={await columnLabels()} />
              </Card>

              <Card title={t("bySpecialty")} help={t("bySpecialtyHelp")} testId="summary-by-specialty">
                <BreakdownTable rows={summary.bySpecialty.map((r) => ({ ...r, label: name(r, t("noSpecialty")) }))} money={money} labels={await columnLabels()} />
              </Card>

              <div className="grid gap-5 lg:grid-cols-2">
                <Card title={t("byType")} testId="summary-by-type">
                  <CountTable rows={summary.byType.map((r) => ({ key: r.key, label: tb(r.key), total: r.total }))} labels={{ name: t("col.name"), count: t("col.count") }} />
                </Card>
                <Card title={t("bySource")} testId="summary-by-source">
                  <CountTable rows={summary.bySource.map((r) => ({ key: r.key, label: tr(`source.${r.key}`), total: r.total }))} labels={{ name: t("col.name"), count: t("col.count") }} />
                </Card>
              </div>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}

async function columnLabels() {
  const t = await getTranslations("cash.summary.col");
  return { name: t("name"), total: t("total"), completed: t("completed"), noShow: t("noShow"), cancelled: t("cancelled"), noShowRate: t("noShowRate"), cash: t("cash") };
}

function Figure({ icon: Icon, label, value, help, testId }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; help?: string; testId: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon aria-hidden className="size-4" />
        {label}
      </span>
      <span className="text-2xl font-light tabular-nums" data-testid={testId}>
        {value}
      </span>
      {help ? <span className="text-xs text-muted-foreground">{help}</span> : null}
    </div>
  );
}

function Card({ title, help, testId, children }: { title: string; help?: string; testId: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5" data-testid={testId}>
      <div className="flex flex-col gap-0.5">
        <h3 className="font-medium">{title}</h3>
        {help ? <p className="text-xs text-muted-foreground">{help}</p> : null}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function BreakdownTable({
  rows,
  money,
  labels,
}: {
  rows: (SummaryRow & { label: string })[];
  money: (minor: number) => string;
  labels: { name: string; total: string; completed: string; noShow: string; cancelled: string; noShowRate: string; cash: string };
}) {
  const num = "py-2 pe-3 text-end tabular-nums";
  return (
    <table className="w-full min-w-[36rem] text-sm">
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th scope="col" className="py-2 pe-3 text-start font-normal">{labels.name}</th>
          <th scope="col" className="py-2 pe-3 text-end font-normal">{labels.total}</th>
          <th scope="col" className="py-2 pe-3 text-end font-normal">{labels.completed}</th>
          <th scope="col" className="py-2 pe-3 text-end font-normal">{labels.noShow}</th>
          <th scope="col" className="py-2 pe-3 text-end font-normal">{labels.cancelled}</th>
          <th scope="col" className="py-2 pe-3 text-end font-normal">{labels.noShowRate}</th>
          <th scope="col" className="py-2 text-end font-normal">{labels.cash}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b last:border-0">
            <th scope="row" className="py-2 pe-3 text-start font-normal">{r.label}</th>
            <td className={cn(num, "font-medium")}>{r.total}</td>
            <td className={num}>{r.counts.completed}</td>
            <td className={num}>{r.counts.no_show}</td>
            <td className={num}>{r.counts.cancelled}</td>
            <td className={num}>{percent(r.noShowRate) ?? "–"}</td>
            <td className="py-2 text-end font-medium tabular-nums whitespace-nowrap">{money(r.cash)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CountTable({ rows, labels }: { rows: { key: string; label: string; total: number }[]; labels: { name: string; count: string } }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-xs text-muted-foreground">
          <th scope="col" className="py-2 pe-3 text-start font-normal">{labels.name}</th>
          <th scope="col" className="py-2 text-end font-normal">{labels.count}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-b last:border-0">
            <th scope="row" className="py-2 pe-3 text-start font-normal">{r.label}</th>
            <td className="py-2 text-end font-medium tabular-nums">{r.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
