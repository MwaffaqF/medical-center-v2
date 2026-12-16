"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Field } from "@/components/form/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { ErrorKey } from "@/lib/form-state";
import { cn } from "@/lib/utils";

export type PickerDoctor = { id: string; name: string; types: { bookingType: "visit" | "revisit" | "session"; label: string }[] };
export type FreeTimesAction = (fd: FormData) => Promise<{ error: ErrorKey } | { ok: true; durationMinutes: number; times: string[] }>;

/**
 * Doctor, booking type, day and time, with the doctor's free times loaded for the chosen day.
 * "Another time" lets reception type any time; outside the free times it needs "Book anyway".
 * Submits as hidden fields: doctorId, bookingType, date, time, override.
 */
export function TimePicker({
  doctors,
  initial,
  freeTimes,
  excludeId,
  fixedType,
  idPrefix,
}: {
  doctors: PickerDoctor[];
  initial: { doctorId?: string; bookingType?: string; date: string; time?: string };
  freeTimes: FreeTimesAction;
  excludeId?: string;
  /** Moving keeps the booking type. */
  fixedType?: "visit" | "revisit" | "session";
  idPrefix: string;
}) {
  const t = useTranslations("reception.new");
  const te = useTranslations("errors");
  const first = doctors.find((d) => d.id === initial.doctorId) ?? doctors[0];
  const [doctorId, setDoctorId] = useState(first?.id ?? "");
  const doctor = doctors.find((d) => d.id === doctorId) ?? first;
  const typeOf = (d: PickerDoctor | undefined, wanted?: string) =>
    fixedType ?? d?.types.find((x) => x.bookingType === wanted)?.bookingType ?? d?.types[0]?.bookingType ?? "visit";
  const [type, setType] = useState(typeOf(first, initial.bookingType));
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time ?? "");
  const [other, setOther] = useState(false);
  const [override, setOverride] = useState(false);
  const [free, setFree] = useState<Awaited<ReturnType<FreeTimesAction>>>();
  const [loading, start] = useTransition();

  useEffect(() => {
    if (!doctorId || !date) return;
    start(async () => {
      const fd = new FormData();
      fd.set("doctorId", doctorId);
      fd.set("bookingType", type);
      fd.set("date", date);
      if (excludeId) fd.set("excludeId", excludeId);
      const result = await freeTimes(fd);
      start(() => setFree(result));
    });
  }, [doctorId, type, date, excludeId, freeTimes]);

  const times = free && "ok" in free ? free.times : [];
  const notFree = Boolean(time) && free !== undefined && "ok" in free && !times.includes(time);

  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="doctorId" value={doctorId} />
      <input type="hidden" name="bookingType" value={type} />
      <input type="hidden" name="time" value={time} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id={`${idPrefix}-doctor`} label={t("doctor")}>
          <NativeSelect
            id={`${idPrefix}-doctor`}
            value={doctorId}
            onChange={(e) => {
              const next = doctors.find((d) => d.id === e.target.value);
              setDoctorId(e.target.value);
              setType(typeOf(next, type));
              setTime("");
            }}
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {fixedType ? null : (
          <Field id={`${idPrefix}-type`} label={t("type")}>
            <NativeSelect
              id={`${idPrefix}-type`}
              value={type}
              onChange={(e) => {
                setType(e.target.value as typeof type);
                setTime("");
              }}
            >
              {(doctor?.types ?? []).map((x) => (
                <option key={x.bookingType} value={x.bookingType}>
                  {x.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Field id={`${idPrefix}-date`} label={t("date")}>
          <Input
            id={`${idPrefix}-date`}
            type="date"
            name="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setTime("");
            }}
          />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2" aria-busy={loading}>
        <legend className="mb-2 text-sm font-medium">
          {free && "ok" in free ? t("freeTimes", { minutes: free.durationMinutes }) : t("otherTime")}
        </legend>
        {loading && !free ? <p className="text-sm text-muted-foreground">{t("loading")}</p> : null}
        {free && "error" in free ? <p className="text-sm text-destructive">{te(free.error)}</p> : null}
        {free && "ok" in free && times.length === 0 ? <p className="text-sm text-muted-foreground">{t("noFreeTimes")}</p> : null}
        {times.length > 0 ? (
          <div className={cn("flex flex-wrap gap-2", loading && "opacity-60")} data-testid={`${idPrefix}-free-times`}>
            {times.map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={time === x && !other}
                onClick={() => {
                  setOther(false);
                  setOverride(false);
                  setTime(x);
                }}
                className={cn(
                  "min-h-11 min-w-16 rounded-xl border px-3 text-sm font-medium tabular-nums transition-colors",
                  time === x && !other ? "border-transparent bg-band text-band-foreground" : "hover:bg-wash",
                )}
              >
                {x}
              </button>
            ))}
          </div>
        ) : null}
        <label className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={other} onChange={(e) => setOther(e.target.checked)} className="size-4" />
          {t("otherTime")}
        </label>
        {other ? (
          <Input type="time" step={300} aria-label={t("otherTime")} value={time} onChange={(e) => setTime(e.target.value)} className="w-40" data-testid={`${idPrefix}-other-time`} />
        ) : null}
        {notFree ? (
          <div className="flex flex-col gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm" role="alert">
            <p className="flex items-start gap-2 text-warning">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {t("overrideWarning")}
            </p>
            <label className="inline-flex min-h-11 items-center gap-2 font-medium">
              <input type="checkbox" name="override" checked={override} onChange={(e) => setOverride(e.target.checked)} className="size-4" />
              {t("override")}
            </label>
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}
