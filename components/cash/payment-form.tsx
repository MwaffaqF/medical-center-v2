"use client";

import { Banknote } from "lucide-react";
import { useTranslations } from "next-intl";
import { useServerForm } from "@/components/form/use-server-form";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PAYMENT_NOTE_MAX } from "@/lib/cash";
import type { FormState } from "@/lib/form-state";

/** Records cash taken for an appointment. The amount starts at what is still owed. */
export function PaymentForm({ id, defaultAmount, currencyLabel, action }: { id: string; defaultAmount: string; currencyLabel: string; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("cash.panel");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    // A new key after each success clears the fields for the next payment.
    <form key={state?.ok ? defaultAmount : "form"} onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="payment-form">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payment-amount">{t("amount")}</Label>
          <div className="flex items-center gap-2">
            <Input
              id="payment-amount"
              name="amount"
              inputMode="decimal"
              autoComplete="off"
              dir="ltr"
              defaultValue={defaultAmount}
              required
              aria-invalid={state?.field === "amount" || undefined}
              className="tabular-nums"
              data-testid="payment-amount"
            />
            <span className="shrink-0 text-sm text-muted-foreground">{currencyLabel}</span>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payment-note">{t("note")}</Label>
          <Input id="payment-note" name="note" maxLength={PAYMENT_NOTE_MAX} placeholder={t("noteHelp")} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="brand" disabled={pending} data-testid="payment-submit">
          <Banknote aria-hidden />
          {t("take")}
        </Button>
        {state?.ok && !pending ? (
          <span role="status" className="text-sm text-success">
            {t("recorded")}
          </span>
        ) : null}
      </div>
      <FormError error={state?.error} />
    </form>
  );
}
