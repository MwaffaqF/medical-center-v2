"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { SpecialtyIcon } from "@/components/specialty-icon";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/form-state";
import { SPECIALTY_ICONS } from "@/lib/specialty-icons";

export type ContentField = {
  name: string;
  label: string;
  kind: "line" | "paragraph" | "number" | "select" | "icon" | "checks";
  /** Text direction of the value: Arabic fields are rtl; numbers, addresses and English are ltr. */
  dir?: "rtl" | "ltr";
  hint?: string;
  required?: boolean;
  /** For select and checks. */
  options?: { value: string; label: string }[];
  /** For checks: the values that start ticked. */
  checked?: string[];
  value?: string;
  /** Shown before the input, e.g. the website address it belongs to. */
  prefix?: string;
};

/** A dashboard form built from a list of fields (specialties, doctors, ...). Values survive an error. */
export function ContentForm({
  fields,
  hidden = {},
  action,
  submitLabel,
  testId,
}: {
  fields: ContentField[];
  hidden?: Record<string, string>;
  action: (fd: FormData) => Promise<FormState>;
  submitLabel: string;
  testId?: string;
}) {
  const t = useTranslations("staff.content");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate data-testid={testId}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map((f) => {
        const id = `${testId ?? "form"}-${f.name}`;
        const invalid = state?.field === f.name || undefined;
        if (f.kind === "icon" || f.kind === "checks") {
          return (
            <fieldset key={f.name} className="flex flex-col gap-2" aria-describedby={f.hint ? `${id}-hint` : undefined}>
              <legend className="mb-2 text-sm font-medium">{f.label}</legend>
              {f.kind === "icon" ? (
                <div className="flex flex-wrap gap-2">
                  <label className="flex size-11 cursor-pointer items-center justify-center rounded-md border border-input text-xs has-checked:border-ring has-checked:ring-2 has-checked:ring-ring">
                    <input type="radio" name={f.name} value="" defaultChecked={!f.value} className="sr-only" />
                    {t("auto")}
                  </label>
                  {SPECIALTY_ICONS.map((key) => (
                    <label
                      key={key}
                      className="flex size-11 cursor-pointer items-center justify-center rounded-md border border-input has-checked:border-ring has-checked:bg-muted has-checked:ring-2 has-checked:ring-ring has-focus-visible:ring-2 has-focus-visible:ring-ring"
                    >
                      <input type="radio" name={f.name} value={key} defaultChecked={f.value === key} className="sr-only" aria-label={t(`icons.${key}`)} />
                      <SpecialtyIcon icon={key} className="size-5" />
                    </label>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {f.options?.map((o) => (
                    <label key={o.value} className="flex min-h-11 items-center gap-3">
                      <input type="checkbox" name={f.name} value={o.value} defaultChecked={f.checked?.includes(o.value)} className="size-5 accent-[var(--accent)]" />
                      <span>{o.label}</span>
                    </label>
                  ))}
                </div>
              )}
              {f.hint ? (
                <p id={`${id}-hint`} className="text-sm text-muted-foreground">
                  {f.hint}
                </p>
              ) : null}
            </fieldset>
          );
        }
        const common = {
          id,
          name: f.name,
          defaultValue: f.value ?? "",
          dir: f.dir,
          required: f.required,
          "aria-invalid": invalid,
          "aria-describedby": f.hint ? `${id}-hint` : undefined,
        };
        return (
          <Field key={f.name} id={id} label={f.label} hint={f.hint}>
            {f.kind === "paragraph" ? (
              <Textarea {...common} rows={4} />
            ) : f.kind === "select" ? (
              <NativeSelect {...common}>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            ) : f.prefix ? (
              <div dir="ltr" className="flex items-stretch">
                <span className="flex items-center rounded-s-md border border-e-0 border-input bg-muted px-3 text-sm text-muted-foreground">{f.prefix}</span>
                <Input {...common} className="rounded-s-none text-start" autoCapitalize="none" spellCheck={false} />
              </div>
            ) : (
              <Input {...common} className={f.dir === "ltr" ? "text-start" : undefined} inputMode={f.kind === "number" ? "numeric" : undefined} />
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
      <SubmitButton pending={pending}>{submitLabel}</SubmitButton>
    </form>
  );
}
