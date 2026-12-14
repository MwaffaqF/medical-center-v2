"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormState } from "@/lib/form-state";

type Row = { bookingType: "visit" | "revisit" | "session"; durationMinutes: number; price: string; isActive: boolean };

/** A doctor's three booking types: on/off, length and price, saved together. */
export function ServicesForm({
  doctorId,
  rows,
  currencySymbol,
  action,
}: {
  doctorId: string;
  rows: Row[];
  currencySymbol: string;
  action: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("staff.services");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate data-testid="services-form">
      <input type="hidden" name="doctorId" value={doctorId} />
      {rows.map((row) => {
        const id = `service-${row.bookingType}`;
        const invalid = (field: string) => state?.field === `${row.bookingType}.${field}` || undefined;
        return (
          <fieldset key={row.bookingType} className="flex flex-col gap-3 rounded-lg border p-4" aria-describedby={`${id}-hint`}>
            <legend className="px-1 font-medium">{t(`types.${row.bookingType}`)}</legend>
            <p id={`${id}-hint`} className="-mt-1 text-sm text-muted-foreground">
              {t(`typeHints.${row.bookingType}`)}
            </p>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name={`${row.bookingType}.active`} defaultChecked={row.isActive} className="size-5 accent-[var(--accent)]" />
              <span>{t("offered")}</span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-minutes`}>{t("minutes")}</Label>
                <Input
                  id={`${id}-minutes`}
                  name={`${row.bookingType}.minutes`}
                  defaultValue={row.durationMinutes}
                  inputMode="numeric"
                  dir="ltr"
                  className="text-start"
                  aria-invalid={invalid("minutes")}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-price`}>{t("price")}</Label>
                <div dir="ltr" className="flex items-stretch">
                  <Input
                    id={`${id}-price`}
                    name={`${row.bookingType}.price`}
                    defaultValue={row.price}
                    inputMode="decimal"
                    className="rounded-e-none text-start"
                    aria-invalid={invalid("price")}
                  />
                  <span className="flex items-center rounded-e-md border border-s-0 border-input bg-muted px-3 text-sm text-muted-foreground">{currencySymbol}</span>
                </div>
              </div>
            </div>
          </fieldset>
        );
      })}
      <FormError error={state?.error} />
      {state?.ok ? (
        <p role="status" className="text-sm text-link">
          {t("saved")}
        </p>
      ) : null}
      <SubmitButton pending={pending}>{t("save")}</SubmitButton>
    </form>
  );
}
