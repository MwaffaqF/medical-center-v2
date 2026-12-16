"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

/** A patient's administrative details (never medical). */
export function PatientForm({
  patient,
  languages,
  action,
}: {
  patient: { id: string; fullName: string; phone: string; preferredLocale: string; notes: string | null };
  languages: { ar: string; en: string };
  action: (fd: FormData) => Promise<FormState>;
}) {
  const t = useTranslations("reception.patient");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="patient-form">
      <input type="hidden" name="id" value={patient.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="patient-name" label={t("fullName")}>
          <Input id="patient-name" name="fullName" defaultValue={patient.fullName} required maxLength={120} aria-invalid={state?.field === "fullName" || state?.error === "name_missing"} />
        </Field>
        <Field id="patient-phone" label={t("phone")}>
          <Input id="patient-phone" name="phone" type="tel" dir="ltr" defaultValue={patient.phone} required aria-invalid={state?.error === "phone_invalid"} />
        </Field>
        <Field id="patient-language" label={t("language")}>
          <NativeSelect id="patient-language" name="preferredLocale" defaultValue={patient.preferredLocale === "en" ? "en" : "ar"}>
            <option value="ar">{languages.ar}</option>
            <option value="en">{languages.en}</option>
          </NativeSelect>
        </Field>
      </div>
      <Field id="patient-notes" label={t("notes")} hint={t("notesHelp")}>
        <Textarea id="patient-notes" name="notes" defaultValue={patient.notes ?? ""} maxLength={2000} aria-describedby="patient-notes-hint" />
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending}>
          {t("save")}
        </Button>
        {state?.ok && !pending ? (
          <span role="status" className="text-sm text-success">
            {t("saved")}
          </span>
        ) : null}
      </div>
      <FormError error={state?.error} />
    </form>
  );
}
