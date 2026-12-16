"use client";

import { Lock, LockOpen, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey, FormState } from "@/lib/form-state";

/** Print button for the cash report. */
export function PrintButton() {
  const t = useTranslations("cash.day");
  return (
    <Button type="button" variant="outline" onClick={() => window.print()}>
      <Printer aria-hidden />
      {t("print")}
    </Button>
  );
}

/** A manager closes a cash day (after counting the cash) or reopens a closed one. Both ask first. */
export function DayClosing({
  date,
  closed,
  canClose,
  labels,
  closeAction,
  reopenAction,
}: {
  date: string;
  closed: boolean;
  canClose: boolean;
  labels: { closeTitle: string; closeHelp: string };
  closeAction: (fd: FormData) => Promise<FormState>;
  reopenAction: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("cash.day");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<ErrorKey>();
  const [pending, start] = useTransition();
  if (!closed && !canClose) return null;

  const submit = () =>
    start(async () => {
      setError(undefined);
      const fd = new FormData();
      fd.set("date", date);
      const result = await (closed ? reopenAction : closeAction)(fd);
      if (result?.error) setError(result.error);
      else setAsking(false);
    });

  return (
    <div className="flex flex-col gap-3">
      {!asking ? (
        <Button type="button" variant={closed ? "outline" : "brand"} onClick={() => setAsking(true)} data-testid={closed ? "day-reopen" : "day-close"}>
          {closed ? <LockOpen aria-hidden /> : <Lock aria-hidden />}
          {closed ? t("reopen") : t("close")}
        </Button>
      ) : (
        <div role="group" aria-label={closed ? t("reopenTitle") : labels.closeTitle} className="flex max-w-md flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm">
          <p className="font-medium">{closed ? t("reopenTitle") : labels.closeTitle}</p>
          <p className="text-sm text-muted-foreground">{closed ? t("reopenHelp") : labels.closeHelp}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={closed ? "outline" : "brand"} disabled={pending} onClick={submit} data-testid="day-confirm">
              {closed ? t("reopenConfirm") : t("closeConfirm")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAsking(false)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
      <FormError error={error} />
    </div>
  );
}
