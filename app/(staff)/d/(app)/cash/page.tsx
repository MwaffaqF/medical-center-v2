import { ChevronLeft, ChevronRight, Download, Lock, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { DayClosing, PrintButton } from "@/components/cash/day-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { formatMoney } from "@/lib/money";
import { addDays, isValidDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { requireClinicAccess } from "@/server/auth/guards";
import { clinicCurrency } from "@/server/cash/currency";
import { cashDayReport, unclosedCashDays } from "@/server/cash/report";
import { clinicNow } from "@/server/reception/appointments";
import { sectionPath } from "@/server/routing/urls";
import { closeCashDayAction, reopenCashDayAction } from "./actions";

// Printing shows only the report (no menu, header or buttons).
const PRINT_CSS = `@media print {
  body * { visibility: hidden; }
  [data-print-area], [data-print-area] * { visibility: visible; }
  [data-print-area] { position: absolute; inset: 0 auto auto 0; width: 100%; }
  [data-print-hide] { display: none !important; }
}`;

export default async function CashPage({ searchParams }: PageProps<"/d/cash">) {
  const { user, clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const isManager = member.role === "manager";
  const params = await searchParams;
  const t = await getTranslations("cash");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;

  const today = clinicNow(clinic.timeZone).date;
  const date = typeof params.date === "string" && isValidDate(params.date) ? params.date : today;
  const viewer = { userId: user.id, role: isManager ? ("manager" as const) : ("receptionist" as const) };
  const [report, currency, unclosed] = await Promise.all([
    cashDayReport(clinic.id, date, viewer, clinic.timeZone),
    clinicCurrency(clinic.id, clinic.currencyCode),
    isManager ? unclosedCashDays(clinic.id, today) : Promise.resolve([]),
  ]);
  const money = (minor: number) => formatMoney(minor, currency, locale);

  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dayFormat = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const shortDay = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const stamp = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const dayLabel = (d: string) => dayFormat.format(new Date(`${d}T12:00:00Z`));
  const cashPath = sectionPath("staff", "/cash");
  const href = (d: string) => `${cashPath}?date=${d}`;
  const appointmentHref = (id: string) => sectionPath("staff", `/appointments/${id}`);
  const doctorName = (d: { nameAr: string; nameEn: string | null }) => localized(locale, d.nameAr, d.nameEn);
  const closed = report.closure !== null;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <PageHeader title={t("day.title")} description={isManager ? t("day.intro") : t("day.introOwn")} />

      {unclosed.length ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm" data-testid="unclosed-days">
          <p className="flex items-center gap-2 font-medium text-warning">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {t("day.unclosed")}
          </p>
          <ul className="flex flex-wrap gap-2">
            {unclosed.map((d) => (
              <li key={d}>
                <Link href={href(d)} className="inline-flex min-h-11 items-center rounded-full border bg-card px-3 hover:bg-muted">
                  {shortDay.format(new Date(`${d}T12:00:00Z`))}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div data-print-hide className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="icon">
            <Link href={href(addDays(date, -1))} aria-label={t("day.previous")} data-testid="cash-previous">
              <ChevronRight aria-hidden className="ltr:hidden" />
              <ChevronLeft aria-hidden className="rtl:hidden" />
            </Link>
          </Button>
          <Button asChild variant={date === today ? "secondary" : "outline"}>
            <Link href={href(today)}>{t("day.today")}</Link>
          </Button>
          <Button asChild variant="outline" size="icon">
            <Link href={href(addDays(date, 1))} aria-label={t("day.next")} data-testid="cash-next">
              <ChevronLeft aria-hidden className="ltr:hidden" />
              <ChevronRight aria-hidden className="rtl:hidden" />
            </Link>
          </Button>
          <form action={cashPath} method="get" className="flex items-center gap-2">
            <label className="sr-only" htmlFor="cash-date-input">
              {t("day.pickDate")}
            </label>
            <Input id="cash-date-input" type="date" name="date" defaultValue={date} className="w-auto" />
            <Button type="submit" variant="outline">
              {t("day.go")}
            </Button>
          </form>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <Button asChild variant="outline">
            <a href={`${cashPath}/export?date=${date}`} download data-testid="cash-csv">
              <Download aria-hidden />
              {t("day.csv")}
            </a>
          </Button>
        </div>
      </div>

      <div data-print-area className="flex flex-col gap-5">
        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5" aria-labelledby="cash-day-title">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="cash-day-title" className="text-lg font-medium" data-testid="cash-date">
                {dayLabel(date)}
              </h2>
              <p className="text-sm text-muted-foreground">{localized(locale, clinic.nameAr, clinic.nameEn)}</p>
            </div>
            <span
              className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium", closed ? "bg-muted text-foreground" : "bg-success/10 text-success")}
              data-testid="cash-day-state"
            >
              {closed ? <Lock aria-hidden className="size-3.5" /> : null}
              {closed ? t("day.closed") : t("day.open")}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted-foreground">{report.ownOnly ? t("day.totalOwn") : t("day.total")}</p>
            <p className="text-3xl font-light tabular-nums" data-testid="cash-total">
              {money(report.total)}
            </p>
            <p className="text-sm text-muted-foreground" data-testid="cash-count">
              {t("day.count", { count: report.count })}
            </p>
          </div>
          {report.closure ? (
            <p className="text-sm text-muted-foreground" data-testid="cash-closure">
              {report.closure.closedByName
                ? t("day.closedBy", { when: stamp.format(report.closure.closedAt), name: report.closure.closedByName, total: money(report.closure.total) })
                : t("day.closedNoName", { when: stamp.format(report.closure.closedAt), total: money(report.closure.total) })}
            </p>
          ) : null}
          {isManager ? (
            <div data-print-hide>
              <DayClosing
                date={date}
                closed={closed}
                canClose={date <= today}
                labels={{ closeTitle: t("day.closeTitle", { date: dayLabel(date) }), closeHelp: t("day.closeHelp", { total: money(report.total) }) }}
                closeAction={closeCashDayAction}
                reopenAction={reopenCashDayAction}
              />
            </div>
          ) : null}
        </section>

        {report.count > 0 ? (
          <div className="grid gap-5 lg:grid-cols-2">
            {!report.ownOnly ? (
              <GroupTable
                title={t("day.byReceiver")}
                testId="cash-by-receiver"
                labels={{ name: t("col.name"), count: t("col.count"), total: t("col.total") }}
                rows={report.byReceiver.map((g) => ({ key: g.id, name: g.name ?? t("day.unknownStaff"), count: g.count, total: money(g.total) }))}
              />
            ) : null}
            <GroupTable
              title={t("day.byDoctor")}
              testId="cash-by-doctor"
              labels={{ name: t("col.name"), count: t("col.count"), total: t("col.total") }}
              rows={report.byDoctor.map((g) => ({ key: g.id, name: doctorName(g), count: g.count, total: money(g.total) }))}
            />
          </div>
        ) : null}

        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5" aria-labelledby="cash-payments-title">
          <h2 id="cash-payments-title" className="font-medium">
            {t("day.payments")}
          </h2>
          {report.payments.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="cash-empty">
              {t("day.empty")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm" data-testid="cash-payments">
                <thead>
                  <tr className="border-b text-start text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pe-3 text-start font-normal">{t("col.time")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-normal">{t("col.reference")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-normal">{t("col.patient")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-normal">{t("col.doctor")}</th>
                    <th scope="col" className="py-2 pe-3 text-end font-normal">{t("col.amount")}</th>
                    {!report.ownOnly ? <th scope="col" className="py-2 pe-3 text-start font-normal">{t("col.receivedBy")}</th> : null}
                    <th scope="col" className="py-2 text-start font-normal">{t("col.note")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.payments.map((p) => (
                    <tr key={p.id} className={cn("border-b last:border-0", p.voided && "text-muted-foreground")} data-testid="cash-payment-row">
                      <td className="py-2 pe-3 tabular-nums" dir="ltr">{p.time}</td>
                      <td className="py-2 pe-3">
                        <Link href={appointmentHref(p.appointmentId)} className="font-mono tabular-nums text-link hover:underline" dir="ltr">
                          {p.referenceCode}
                        </Link>
                      </td>
                      <td className="py-2 pe-3">
                        {p.patientName}
                        <span className="block text-xs text-muted-foreground">{tb(p.bookingType)}</span>
                      </td>
                      <td className="py-2 pe-3">{doctorName(p.doctor)}</td>
                      <td className={cn("py-2 pe-3 text-end font-medium tabular-nums whitespace-nowrap", p.voided && "line-through")}>{money(p.amount)}</td>
                      {!report.ownOnly ? <td className="py-2 pe-3">{p.receivedByName ?? t("day.unknownStaff")}</td> : null}
                      <td className="py-2">
                        {p.note}
                        {p.voided ? <span className="block text-destructive">{t("day.voidedNote", { reason: p.voidReason ?? "" })}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function GroupTable({ title, rows, labels, testId }: { title: string; rows: { key: string; name: string; count: number; total: string }[]; labels: { name: string; count: string; total: string }; testId: string }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5" data-testid={testId}>
      <h2 className="font-medium">{title}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th scope="col" className="py-2 pe-3 text-start font-normal">{labels.name}</th>
            <th scope="col" className="py-2 pe-3 text-end font-normal">{labels.count}</th>
            <th scope="col" className="py-2 text-end font-normal">{labels.total}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b last:border-0">
              <td className="py-2 pe-3">{r.name}</td>
              <td className="py-2 pe-3 text-end tabular-nums">{r.count}</td>
              <td className="py-2 text-end font-medium tabular-nums whitespace-nowrap">{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
