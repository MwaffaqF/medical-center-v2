"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ErrorKey } from "@/lib/form-state";
import { cn } from "@/lib/utils";

type Affected = { id: string; code: string; name: string; phone: string; time: string };
type Action = (fd: FormData) => Promise<{ error?: ErrorKey; field?: string; ok?: boolean; affected?: Affected[] } | undefined>;
export type DaySession = { id: string; start: string; end: string; status: "open" | "closed"; note: string | null };

/** One day of the planner: its sessions, with add, edit, close/reopen and delete. */
export function DaySessions({
  date,
  label,
  isPast,
  isToday,
  doctorId,
  sessions,
  stepMinutes,
  freeTimes,
  actions,
}: {
  date: string;
  label: string;
  isPast: boolean;
  isToday: boolean;
  doctorId: string;
  sessions: DaySession[];
  stepMinutes: number;
  /** Free start times for the chosen booking type (none on past days). */
  freeTimes: string[];
  actions: { create: Action; update: Action; setStatus: Action; remove: Action };
}) {
  const t = useTranslations("staff.availability");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  const [errorField, setErrorField] = useState<string>();
  // A change that would leave booked patients outside the doctor's hours waits for a second click.
  const [warning, setWarning] = useState<{ affected: Affected[]; retry: () => void }>();

  const run = (fn: Action, fd: FormData, after?: () => void) =>
    start(async () => {
      setError(undefined);
      setErrorField(undefined);
      setWarning(undefined);
      const result = await fn(fd);
      if (result?.affected?.length) {
        setError(result.error);
        setWarning({
          affected: result.affected,
          retry: () => {
            fd.set("confirm", "1");
            run(fn, fd, after);
          },
        });
      } else if (result?.error) {
        setError(result.error);
        setErrorField(result.field);
      } else after?.();
    });

  const submit = (event: FormEvent<HTMLFormElement>, sessionId?: string) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    fd.set("doctorId", doctorId);
    fd.set("date", date);
    if (sessionId) fd.set("id", sessionId);
    run(sessionId ? actions.update : actions.create, fd, () => setEditing(null));
  };

  const simple = (fn: Action, id: string, extra: Record<string, string> = {}) => {
    const fd = new FormData();
    fd.set("id", id);
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    run(fn, fd);
  };

  const form = (session?: DaySession) => (
    <form onSubmit={(e) => submit(e, session?.id)} className="flex flex-col gap-3 rounded-lg border bg-card p-3" noValidate data-testid="session-form">
      <div className="grid grid-cols-2 gap-2">
        {(["start", "end"] as const).map((name) => (
          <div key={name} className="flex flex-col gap-1">
            <Label htmlFor={`${date}-${session?.id ?? "new"}-${name}`}>{t(name)}</Label>
            <Input
              id={`${date}-${session?.id ?? "new"}-${name}`}
              name={name}
              type="time"
              step={stepMinutes * 60}
              dir="ltr"
              required
              defaultValue={session?.[name] ?? (name === "start" ? "10:00" : "14:00")}
              aria-invalid={errorField === name || undefined}
            />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${date}-${session?.id ?? "new"}-note`}>{t("note")}</Label>
        <Input id={`${date}-${session?.id ?? "new"}-note`} name="note" maxLength={300} defaultValue={session?.note ?? ""} />
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {t("save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );

  return (
    <section
      className={cn("flex flex-col gap-3 rounded-xl border p-3", isToday ? "border-ring bg-card" : "bg-card", isPast && "opacity-60")}
      aria-labelledby={`day-${date}`}
      data-testid={`day-${date}`}
    >
      <h2 id={`day-${date}`} className="flex items-baseline justify-between gap-2 font-medium">
        <span>{label}</span>
        {isToday ? <span className="text-xs text-link">{t("today")}</span> : null}
      </h2>
      {sessions.length === 0 && editing !== "new" ? <p className="text-sm text-muted-foreground">{t("noSessions")}</p> : null}
      <ul className="flex flex-col gap-2">
        {sessions.map((s) =>
          editing === s.id ? (
            <li key={s.id}>{form(s)}</li>
          ) : (
            <li
              key={s.id}
              className={cn("flex flex-col gap-2 rounded-lg border p-3", s.status === "closed" ? "border-dashed bg-muted/50" : "bg-muted")}
              data-testid={`session-${s.start}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span dir="ltr" className={cn("font-medium tabular-nums", s.status === "closed" && "line-through")}>
                  {s.start} – {s.end}
                </span>
                {s.status === "closed" ? <span className="text-xs text-destructive">{t("closed")}</span> : null}
              </div>
              {s.note ? <p className="text-sm text-muted-foreground">{s.note}</p> : null}
              {!isPast ? (
                <div className="flex flex-wrap gap-1" role="group" aria-label={t("sessionLabel", { start: s.start, end: s.end })}>
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(s.id)}>
                    {t("edit")}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => simple(actions.setStatus, s.id, { status: s.status === "open" ? "closed" : "open" })}>
                    {s.status === "open" ? t("close") : t("reopen")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm(t("confirmDelete"))) simple(actions.remove, s.id);
                    }}
                  >
                    {t("delete")}
                  </Button>
                </div>
              ) : null}
            </li>
          ),
        )}
      </ul>
      {editing === "new" ? form() : null}
      <FormError error={error} />
      {warning ? (
        <div className="flex flex-col gap-2 rounded-lg border border-destructive/40 p-3 text-sm" data-testid="affected">
          <p className="font-medium">{t("affected.title")}</p>
          <ul className="flex flex-col gap-1">
            {warning.affected.map((a) => (
              <li key={a.id}>
                <span dir="ltr" className="tabular-nums">
                  {a.time}
                </span>{" "}
                · {a.name} ·{" "}
                <a href={`tel:${a.phone}`} dir="ltr" className="text-link underline-offset-4 hover:underline">
                  {a.phone}
                </a>{" "}
                · {t("affected.code")}{" "}
                <span dir="ltr" className="font-mono">
                  {a.code}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">{t("affected.hint")}</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={warning.retry}>
              {t("affected.confirm")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setWarning(undefined);
                setError(undefined);
              }}
            >
              {t("cancel")}
            </Button>
          </div>
        </div>
      ) : null}
      {!isPast && sessions.some((s) => s.status === "open") ? (
        <details className="group text-sm" data-testid={`free-${date}`}>
          <summary className="cursor-pointer text-link">{t("freeTimes", { count: freeTimes.length })}</summary>
          {freeTimes.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1" dir="ltr">
              {freeTimes.map((time) => (
                <li key={time} className="rounded-md border bg-muted px-2 py-0.5 tabular-nums">
                  {time}
                </li>
              ))}
            </ul>
          ) : null}
        </details>
      ) : null}
      {!isPast && editing === null ? (
        <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          {t("add")}
        </Button>
      ) : null}
    </section>
  );
}
