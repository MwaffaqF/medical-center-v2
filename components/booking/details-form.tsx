"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { BookingErrorCode } from "@/server/booking/errors";

export type Details = { fullName: string; phone: string; note: string; consent: boolean; website: string };

/** Name, phone (Syrian numbers by default), optional note, the privacy agreement and a hidden honeypot field. */
export function DetailsForm({
  details,
  onChange,
  error,
  privacyHref,
  onSubmit,
  submitLabel,
  pending = false,
  children,
}: {
  details: Details;
  onChange: (d: Details) => void;
  error: { code: BookingErrorCode; field?: string } | null;
  privacyHref: string;
  onSubmit: () => void;
  submitLabel: string;
  pending?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations("booking");
  const set = (patch: Partial<Details>) => onChange({ ...details, ...patch });
  const invalid = (field: string) => (error?.field === field ? true : undefined);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      data-testid="booking-details"
    >
      {error ? (
        <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="booking-error">
          {t(`errors.${error.code}`)}
        </p>
      ) : null}
      {children}
      <div className="flex flex-col gap-2">
        <label htmlFor="bk-name" className="text-sm font-medium">
          {t("fullName")}
        </label>
        <Input id="bk-name" name="fullName" autoComplete="name" required minLength={2} maxLength={120} value={details.fullName} onChange={(e) => set({ fullName: e.target.value })} aria-invalid={invalid("fullName")} aria-describedby="bk-name-hint" />
        <p id="bk-name-hint" className="text-sm text-muted-foreground">
          {t("fullNameHint")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="bk-phone" className="text-sm font-medium">
          {t("phone")}
        </label>
        <div className="flex items-stretch gap-2" dir="ltr">
          <span aria-hidden className="flex items-center rounded-md border bg-muted px-3 text-sm text-muted-foreground">
            +963
          </span>
          <Input id="bk-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} placeholder="09XX XXX XXX" value={details.phone} onChange={(e) => set({ phone: e.target.value })} aria-invalid={invalid("phone")} aria-describedby="bk-phone-hint" />
        </div>
        <p id="bk-phone-hint" className="text-sm text-muted-foreground">
          {t("phoneHint")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="bk-note" className="text-sm font-medium">
          {t("note")}
        </label>
        <Textarea id="bk-note" name="note" rows={2} maxLength={500} value={details.note} onChange={(e) => set({ note: e.target.value })} aria-invalid={invalid("note")} aria-describedby="bk-note-hint" />
        <p id="bk-note-hint" className="text-sm text-muted-foreground">
          {t("noteHint")}
        </p>
      </div>
      {/* Hidden from people: only bots fill it in. */}
      <div aria-hidden className="pointer-events-none absolute size-px overflow-hidden opacity-0 [clip-path:inset(50%)]">
        <label htmlFor="bk-website">Website</label>
        <input id="bk-website" name="website" tabIndex={-1} autoComplete="off" value={details.website} onChange={(e) => set({ website: e.target.value })} />
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="consent" required checked={details.consent} onChange={(e) => set({ consent: e.target.checked })} aria-invalid={invalid("consent")} className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
        <span>
          {t("consent")}{" "}
          <a href={privacyHref} target="_blank" rel="noopener" className="text-link underline underline-offset-4">
            {t("privacy")}
          </a>
        </span>
      </label>
      <Button type="submit" variant="brand" size="lg" disabled={pending} className="w-full rounded-full sm:w-auto sm:self-start" data-testid="details-next">
        {submitLabel}
      </Button>
    </form>
  );
}
