"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/form-state";

export function ChangePasswordForm({ action, minLength }: { action: (formData: FormData) => Promise<FormState>; minLength: number }) {
  const t = useTranslations("auth");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field id="currentPassword" label={t("currentPassword")}>
        <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
      </Field>
      <Field id="newPassword" label={t("newPassword")} hint={t("passwordHint", { min: minLength })}>
        <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required aria-describedby="newPassword-hint" />
      </Field>
      <FormError error={state?.error} />
      <SubmitButton pending={pending}>{t("changePasswordSubmit")}</SubmitButton>
    </form>
  );
}
