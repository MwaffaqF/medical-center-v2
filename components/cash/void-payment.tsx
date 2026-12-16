"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VOID_REASON_MAX } from "@/lib/cash";
import type { ErrorKey, FormState } from "@/lib/form-state";

/** Cancels (voids) a payment, after asking why. */
export function VoidPayment({ id, action }: { id: string; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("cash.void");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<ErrorKey>();
  const [pending, start] = useTransition();

  if (!open)
    return (
      <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setOpen(true)} data-testid="payment-void-open">
        {t("open")}
      </Button>
    );

  return (
    <form
      className="flex w-full flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(undefined);
          const fd = new FormData();
          fd.set("id", id);
          fd.set("reason", reason);
          const result = await action(fd);
          if (result?.error) setError(result.error);
          else setOpen(false);
        });
      }}
      data-testid="payment-void-form"
    >
      <p className="font-medium">{t("title")}</p>
      <p className="text-sm text-muted-foreground">{t("help")}</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`void-reason-${id}`}>{t("reason")}</Label>
        <Textarea id={`void-reason-${id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={VOID_REASON_MAX} required className="min-h-16" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending} data-testid="payment-void-confirm">
          {t("confirm")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("keep")}
        </Button>
      </div>
      <FormError error={error} />
    </form>
  );
}
