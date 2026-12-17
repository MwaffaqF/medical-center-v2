"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/form-state";

export function TwoFactorForm({ action }: { action: (formData: FormData) => Promise<FormState> }) {
  const t = useTranslations("auth.twoFactor");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field id="code" label={t("code")}>
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={9} required className="text-start tracking-widest" />
      </Field>
      <FormError error={state?.error} />
      <SubmitButton pending={pending}>{t("submit")}</SubmitButton>
    </form>
  );
}
