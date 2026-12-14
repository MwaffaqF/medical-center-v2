"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";

export type SettingsField = {
  name: string;
  kind: "line" | "paragraph" | "tel" | "url" | "number" | "select";
  /** Text direction of the value: Arabic fields are rtl; numbers, links and English are ltr. */
  dir?: "rtl" | "ltr";
  options?: { value: string; label: string }[];
  hint?: string;
  required?: boolean;
  value: string;
};

/** One section of the clinic settings. Labels come from `staff.settings.fields.<name>`. */
export function ClinicSettingsForm({ section, fields, action }: { section: string; fields: SettingsField[]; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("staff.settings");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate data-testid={`settings-${section}`}>
      <input type="hidden" name="section" value={section} />
      {fields.map((f) => {
        const id = `${section}-${f.name}`;
        const common = {
          id,
          name: f.name,
          defaultValue: f.value,
          dir: f.dir,
          required: f.required,
          "aria-invalid": state?.field === f.name || undefined,
          "aria-describedby": f.hint ? `${id}-hint` : undefined,
        };
        const ltr = f.dir === "ltr" ? "text-start" : undefined;
        return (
          <Field key={f.name} id={id} label={t(`fields.${f.name}`)} hint={f.hint}>
            {f.kind === "paragraph" ? (
              <Textarea {...common} rows={f.name.startsWith("privacy") ? 8 : 4} />
            ) : f.kind === "select" ? (
              <NativeSelect {...common}>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <Input
                {...common}
                className={ltr}
                type={f.kind === "tel" ? "tel" : f.kind === "url" ? "url" : "text"}
                inputMode={f.kind === "tel" ? "tel" : f.kind === "number" ? "numeric" : f.kind === "url" ? "url" : undefined}
              />
            )}
          </Field>
        );
      })}
      <FormError error={state?.error} />
      {state?.ok ? (
        <p role="status" className="text-sm text-link">
          {t("saved")}
        </p>
      ) : null}
      <SubmitButton pending={pending}>{t("save")}</SubmitButton>
    </form>
  );
}
