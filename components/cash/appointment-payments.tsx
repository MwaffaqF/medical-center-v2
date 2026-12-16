import { Banknote } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { formatMoney, moneyInputValue } from "@/lib/money";
import { cn } from "@/lib/utils";
import { recordPaymentAction, voidPaymentAction } from "@/app/(staff)/d/(app)/cash/actions";
import { requireClinicAccess } from "@/server/auth/guards";
import { clinicCurrency } from "@/server/cash/currency";
import { appointmentPayments } from "@/server/cash/payments";
import { PaymentForm } from "./payment-form";
import { VoidPayment } from "./void-payment";

/**
 * The appointment panel's payment card (Plan 6): price, paid and left to pay, the form to record
 * cash, and the appointment's payments. Self-contained, so the panel adds it with one line.
 */
export async function AppointmentPayments({ appointmentId }: { appointmentId: string }) {
  const { user, clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const viewer = { userId: user.id, role: member.role === "manager" ? ("manager" as const) : ("receptionist" as const) };
  const [data, currency] = await Promise.all([appointmentPayments(clinic.id, appointmentId, viewer, clinic.timeZone), clinicCurrency(clinic.id, clinic.currencyCode)]);
  if (!data) return null;
  const t = await getTranslations("cash.panel");
  const locale = (await getLocale()) as Locale;
  const money = (minor: number) => formatMoney(minor, currency, locale);
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const stamp = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const settled = data.balance === 0;

  return (
    <section aria-labelledby="panel-payment" className="flex flex-col gap-4 rounded-2xl border bg-card p-5" data-testid="panel-payment">
      <h2 id="panel-payment" className="flex items-center gap-2 font-medium">
        <Banknote aria-hidden className="size-4 text-muted-foreground" />
        {t("title")}
      </h2>
      <dl className="grid grid-cols-3 gap-3">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{t("price")}</dt>
          <dd className="font-medium tabular-nums">{data.price === null ? t("noPrice") : money(data.price)}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">{t("paid")}</dt>
          <dd className="font-medium tabular-nums" data-testid="payment-paid">
            {money(data.paid)}
          </dd>
        </div>
        {data.balance !== null ? (
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{t("balance")}</dt>
            <dd className={cn("font-medium tabular-nums", settled ? "text-success" : "text-warning")} data-testid="payment-balance">
              {settled ? t("paidInFull") : money(data.balance)}
            </dd>
          </div>
        ) : null}
      </dl>

      {data.canTake && !settled ? (
        <PaymentForm
          id={appointmentId}
          defaultAmount={moneyInputValue(data.balance, currency.decimals)}
          currencyLabel={locale === "ar" ? currency.symbolAr : currency.symbolEn}
          action={recordPaymentAction}
        />
      ) : !settled ? (
        <p className="rounded-xl bg-muted p-3 text-sm" data-testid="payment-unavailable">
          {data.todayClosed ? t("todayClosed") : t("notYet")}
        </p>
      ) : null}

      {data.payments.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm text-muted-foreground">{t("payments")}</h3>
          <ul className="flex flex-col divide-y rounded-xl border">
            {data.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3" data-testid="payment-row">
                <div className="flex min-w-0 flex-col">
                  <span className={cn("font-medium tabular-nums", p.voidedAt && "text-muted-foreground line-through")}>{money(p.amount)}</span>
                  <span className="text-xs text-muted-foreground">
                    {stamp.format(p.receivedAt)}
                    {p.receivedByName ? ` · ${t("by", { name: p.receivedByName })}` : ""}
                  </span>
                  {p.note ? <span className="text-sm">{p.note}</span> : null}
                  {p.voidedAt ? (
                    <span className="text-sm text-destructive">
                      {p.voidedByName ? t("voidedBy", { name: p.voidedByName }) : t("voided")}
                      {p.voidReason ? `: ${p.voidReason}` : ""}
                    </span>
                  ) : null}
                </div>
                {p.canVoid ? <VoidPayment id={p.id} action={voidPaymentAction} /> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
