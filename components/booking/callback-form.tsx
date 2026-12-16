"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import type { BookingErrorCode } from "@/server/booking/errors";
import type { FlowType } from "./booking-flow";
import { DetailsForm, type Details } from "./details-form";
import { CheckMark } from "./check-mark";
import { Turnstile } from "./turnstile";

const PERIODS = ["any", "morning", "afternoon", "evening"] as const;

/** "Request a call back": a preferred day and part of the day, plus the visitor's details. */
export function CallBackForm({
  doctorId,
  bookingType,
  locale,
  privacyHref,
  siteKey,
  details,
  onDetails,
  send,
}: {
  doctorId: string;
  bookingType: FlowType;
  locale: "ar" | "en";
  privacyHref: string;
  siteKey: string | null;
  details: Details;
  onDetails: (d: Details) => void;
  send: (fd: FormData) => Promise<{ error?: BookingErrorCode; field?: string; referenceCode?: string } | undefined>;
}) {
  const t = useTranslations("booking");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredPeriod, setPreferredPeriod] = useState<(typeof PERIODS)[number]>("any");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<{ code: BookingErrorCode; field?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center" role="status" data-testid="request-done">
        <CheckMark />
        <p className="text-xl font-medium">{t("request.doneTitle")}</p>
        <p className="text-muted-foreground">{t("request.doneBody", { code: done })}</p>
      </div>
    );
  }

  const submit = () => {
    const fd = new FormData();
    fd.set("doctorId", doctorId);
    fd.set("bookingType", bookingType);
    fd.set("preferredDate", preferredDate);
    fd.set("preferredPeriod", preferredPeriod);
    fd.set("fullName", details.fullName);
    fd.set("phone", details.phone);
    fd.set("note", details.note);
    fd.set("consent", details.consent ? "on" : "");
    fd.set("website", details.website);
    fd.set("locale", locale);
    if (token) fd.set("cf-turnstile-response", token);
    setError(null);
    startTransition(async () => {
      const result = await send(fd);
      startTransition(() => {
        if (result?.referenceCode) setDone(result.referenceCode);
        else setError({ code: result?.error ?? "unknown", field: result?.field });
      });
    });
  };

  return (
    <DetailsForm details={details} onChange={onDetails} error={error} privacyHref={privacyHref} onSubmit={submit} submitLabel={pending ? t("sending") : t("request.send")} pending={pending || (Boolean(siteKey) && !token)}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="rq-date" className="text-sm font-medium">
            {t("request.date")}
          </label>
          <input
            id="rq-date"
            type="date"
            value={preferredDate}
            onChange={(e) => setPreferredDate(e.target.value)}
            aria-invalid={error?.field === "preferredDate" ? true : undefined}
            className="flex h-11 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t("request.period")}</legend>
          <div className="flex flex-wrap gap-2">
            {PERIODS.map((p) => (
              <label key={p} className="inline-flex min-h-11 cursor-pointer items-center rounded-full border bg-card px-3 text-sm has-[:checked]:border-band has-[:checked]:bg-soft has-[:checked]:text-soft-foreground">
                <input type="radio" name="preferredPeriod" value={p} checked={preferredPeriod === p} onChange={() => setPreferredPeriod(p)} className="sr-only" />
                {p === "any" ? t("request.any") : t(p)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {siteKey ? <Turnstile siteKey={siteKey} locale={locale} onToken={setToken} /> : null}
    </DetailsForm>
  );
}
