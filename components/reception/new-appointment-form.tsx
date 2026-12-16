"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ErrorKey, FormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";
import { TimePicker, type FreeTimesAction, type PickerDoctor } from "./time-picker";

type Found = { error: ErrorKey } | { ok: true; phone: string; patients: { id: string; fullName: string; lastVisit: string | null }[] };

/** Reception's new appointment: the patient (by phone), then doctor, type, day and time. */
export function NewAppointmentForm({
  doctors,
  initial,
  sources,
  locale,
  actions,
}: {
  doctors: PickerDoctor[];
  initial: { doctorId?: string; bookingType?: string; date: string; time?: string; phone?: string; patientId?: string; requestId?: string };
  sources: { value: string; label: string }[];
  locale: "ar" | "en";
  actions: { find: (fd: FormData) => Promise<Found>; freeTimes: FreeTimesAction; create: (fd: FormData) => Promise<FormState> };
}) {
  const t = useTranslations("reception.new");
  const { state, pending, onSubmit } = useServerForm(actions.create);
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [found, setFound] = useState<Found>();
  const [patientId, setPatientId] = useState("");
  const [searching, start] = useTransition();
  const dayFmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

  const search = () =>
    start(async () => {
      const fd = new FormData();
      fd.set("phone", phone);
      const result = await actions.find(fd);
      start(() => {
        setFound(result);
        const list = "ok" in result ? result.patients : [];
        setPatientId(list.find((p) => p.id === initial.patientId)?.id ?? list[list.length - 1]?.id ?? "");
      });
    });

  // Opened from a patient's page: look the number up straight away.
  const searched = useRef(false);
  useEffect(() => {
    if (searched.current || !initial.phone) return;
    searched.current = true;
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, []);

  const patients = found && "ok" in found ? found.patients : [];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" data-testid="new-appointment-form">
      {initial.requestId ? <input type="hidden" name="requestId" value={initial.requestId} /> : null}
      <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5">
        <h2 className="font-medium">{t("patientStep")}</h2>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field id="new-phone" label={t("phone")}>
              <Input
                id="new-phone"
                name="phone"
                type="tel"
                dir="ltr"
                inputMode="tel"
                autoComplete="off"
                required
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setFound(undefined);
                }}
                onBlur={() => {
                  if (!found && phone.replace(/\D/g, "").length >= 9) search();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    search();
                  }
                }}
              />
            </Field>
          </div>
          <Button type="button" variant="outline" onClick={search} disabled={searching || phone.trim().length < 3} data-testid="find-patient">
            <Search aria-hidden />
            {t("find")}
          </Button>
        </div>
        {found && "error" in found ? <FormError error={found.error} /> : null}
        {found && "ok" in found ? (
          <fieldset className="flex flex-col gap-2" data-testid="patient-choices">
            <legend className="mb-2 text-sm text-muted-foreground">{patients.length > 0 ? t("found") : t("noneFound")}</legend>
            {patients.map((p) => (
              <label key={p.id} className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2", patientId === p.id && "border-ring bg-wash")}>
                <input type="radio" name="patientChoice" checked={patientId === p.id} onChange={() => setPatientId(p.id)} className="size-4" />
                <span className="flex flex-col">
                  <span className="font-medium">{p.fullName}</span>
                  <span className="text-xs text-muted-foreground">{p.lastVisit ? t("lastVisit", { date: dayFmt.format(new Date(p.lastVisit)) }) : t("neverVisited")}</span>
                </span>
              </label>
            ))}
            {patients.length > 0 ? (
              <label className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2", patientId === "" && "border-ring bg-wash")}>
                <input type="radio" name="patientChoice" checked={patientId === ""} onChange={() => setPatientId("")} className="size-4" />
                <span className="font-medium">{t("newPatient")}</span>
              </label>
            ) : null}
            <input type="hidden" name="patientId" value={patientId} />
            {patientId === "" ? (
              <Field id="new-name" label={t("fullName")}>
                <Input id="new-name" name="fullName" required autoComplete="off" maxLength={120} />
              </Field>
            ) : null}
          </fieldset>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border bg-card p-5">
        <h2 className="font-medium">{t("appointmentStep")}</h2>
        <TimePicker doctors={doctors} initial={initial} freeTimes={actions.freeTimes} idPrefix="new" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="new-source" label={t("source")}>
            <NativeSelect id="new-source" name="source" defaultValue="phone">
              {sources.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="new-note" label={t("note")}>
            <Textarea id="new-note" name="note" maxLength={2000} className="min-h-11" />
          </Field>
        </div>
      </section>

      <FormError error={state?.error} />
      <div className="sm:max-w-xs">
        <SubmitButton pending={pending}>{t("save")}</SubmitButton>
      </div>
    </form>
  );
}
