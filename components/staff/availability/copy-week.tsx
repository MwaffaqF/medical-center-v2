"use client";

import { Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey } from "@/lib/form-state";
import type { CopyPlan } from "@/server/clinics/availability";

type State = { error?: ErrorKey; ok?: boolean; plan?: CopyPlan };

/**
 * "Copy previous week": choose one doctor or every doctor, review what will be added and what is
 * skipped (with the reason), then copy. Nothing is saved before the second button.
 */
export function CopyWeek({
  doctorId,
  fromWeek,
  toWeek,
  doctorNames,
  dayNames,
  action,
}: {
  doctorId: string;
  fromWeek: string;
  toWeek: string;
  doctorNames: Record<string, string>;
  dayNames: Record<string, string>;
  action: (fd: FormData) => Promise<State>;
}) {
  const t = useTranslations("staff.availability.copy");
  const tp = useTranslations("staff.availability");
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<"doctor" | "all">("doctor");
  const [plan, setPlan] = useState<CopyPlan>();
  const [done, setDone] = useState<number>();
  const [error, setError] = useState<ErrorKey>();
  const [pending, start] = useTransition();

  const send = (dryRun: boolean) =>
    start(async () => {
      const fd = new FormData();
      fd.set("fromWeek", fromWeek);
      fd.set("toWeek", toWeek);
      if (scope === "doctor") fd.set("doctorId", doctorId);
      fd.set("dryRun", String(dryRun));
      const result = await action(fd);
      setError(result.error);
      if (result.error) return;
      if (dryRun) {
        setPlan(result.plan);
        setDone(undefined);
      } else {
        setPlan(undefined);
        setOpen(false);
        setDone(result.plan?.planned.length ?? 0);
      }
    });

  const close = () => {
    setOpen(false);
    setPlan(undefined);
    setError(undefined);
  };

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setOpen(true);
            setDone(undefined);
          }}
        >
          <Copy aria-hidden />
          {t("open")}
        </Button>
        {done !== undefined ? (
          <p role="status" className="text-sm text-link">
            {t("done", { count: done })}
          </p>
        ) : null}
      </div>
    );
  }

  const line = (item: CopyPlan["planned"][number]) => `${doctorNames[item.doctorId] ?? ""} · ${dayNames[item.date] ?? item.date} · ${item.start} – ${item.end}`;

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-4" data-testid="copy-week" aria-labelledby="copy-week-title">
      <h2 id="copy-week-title" className="text-lg">
        {t("title")}
      </h2>
      <fieldset className="flex flex-col gap-2" disabled={pending}>
        <legend className="mb-1 text-sm font-medium">{t("scope")}</legend>
        {(["doctor", "all"] as const).map((value) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="copy-scope"
              value={value}
              checked={scope === value}
              onChange={() => {
                setScope(value);
                setPlan(undefined);
              }}
              className="size-4 accent-primary"
            />
            {value === "doctor" ? t("thisDoctor") : t("allDoctors")}
          </label>
        ))}
      </fieldset>
      {plan ? (
        <div className="flex flex-col gap-3" data-testid="copy-review">
          {plan.planned.length === 0 && plan.skipped.length === 0 ? <p className="text-sm text-muted-foreground">{t("nothing")}</p> : null}
          {plan.planned.length > 0 ? (
            <div>
              <h3 className="text-sm font-medium">{t("planned", { count: plan.planned.length })}</h3>
              <ul className="mt-1 flex flex-col gap-1 text-sm" data-testid="copy-planned">
                {plan.planned.map((item) => (
                  <li key={`${item.doctorId}-${item.date}-${item.start}`}>{line(item)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {plan.skipped.length > 0 ? (
            <div>
              <h3 className="text-sm font-medium">{t("skipped", { count: plan.skipped.length })}</h3>
              <ul className="mt-1 flex flex-col gap-1 text-sm text-muted-foreground" data-testid="copy-skipped">
                {plan.skipped.map((item) => (
                  <li key={`${item.doctorId}-${item.date}-${item.start}`}>
                    {line(item)} — {t(`reasons.${item.reason}`)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      <FormError error={error} />
      <div className="flex flex-wrap gap-2">
        {plan && plan.planned.length > 0 ? (
          <Button type="button" size="sm" disabled={pending} onClick={() => send(false)}>
            {t("confirm", { count: plan.planned.length })}
          </Button>
        ) : (
          <Button type="button" size="sm" disabled={pending} onClick={() => send(true)}>
            {t("review")}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={close}>
          {tp("cancel")}
        </Button>
      </div>
    </section>
  );
}
