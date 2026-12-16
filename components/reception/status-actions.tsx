"use client";

import { Ban, Check, CheckCheck, DoorOpen, RotateCcw, UserX, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CANCEL_REASON_MAX, type StatusAction } from "@/lib/appointments";
import type { ErrorKey, FormState } from "@/lib/form-state";

const ICONS: Record<StatusAction, LucideIcon> = { confirm: Check, check_in: DoorOpen, complete: CheckCheck, no_show: UserX, cancel: Ban, reopen: RotateCcw };

/** The appointment panel's status buttons. Cancel asks for an optional reason first. */
export function StatusActions({ id, actions, action }: { id: string; actions: StatusAction[]; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("reception");
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");

  const run = (name: StatusAction, extra: Record<string, string> = {}) =>
    start(async () => {
      setError(undefined);
      const fd = new FormData();
      fd.set("id", id);
      fd.set("action", name);
      for (const [k, v] of Object.entries(extra)) fd.set(k, v);
      const result = await action(fd);
      if (result?.error) setError(result.error);
      else {
        setCancelling(false);
        setReason("");
      }
    });

  if (actions.length === 0) return <p className="text-sm text-muted-foreground">{t("panel.noActions")}</p>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {actions.map((name, i) => {
          const Icon = ICONS[name];
          const quiet = name === "cancel" || name === "no_show";
          return (
            <Button
              key={name}
              type="button"
              variant={i === 0 && !quiet ? "brand" : name === "cancel" ? "ghost" : "outline"}
              className={name === "cancel" ? "text-destructive" : undefined}
              disabled={pending}
              aria-expanded={name === "cancel" ? cancelling : undefined}
              onClick={() => (name === "cancel" ? setCancelling((v) => !v) : run(name))}
              data-testid={`status-${name}`}
            >
              <Icon aria-hidden />
              {t(`action.${name}`)}
            </Button>
          );
        })}
      </div>
      {cancelling ? (
        <form
          className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            run("cancel", { reason });
          }}
          data-testid="cancel-form"
        >
          <p className="font-medium">{t("panel.cancelTitle")}</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cancel-reason">{t("panel.cancelReasonLabel")}</Label>
            <Textarea id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={CANCEL_REASON_MAX} className="min-h-16" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" disabled={pending} data-testid="cancel-confirm">
              {t("panel.cancelConfirm")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setCancelling(false)}>
              {t("panel.keep")}
            </Button>
          </div>
        </form>
      ) : null}
      <FormError error={error} />
    </div>
  );
}
