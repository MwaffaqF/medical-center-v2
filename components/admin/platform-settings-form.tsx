"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import type { FormState } from "@/lib/form-state";

type Values = { nameAr: string; nameEn: string; whatsappNumber: string };

export function PlatformSettingsForm({ action, values }: { action: (formData: FormData) => Promise<FormState>; values: Values }) {
  const t = useTranslations("admin.settings");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field id="nameAr" label={t("nameAr")}>
        <Input id="nameAr" name="nameAr" defaultValue={values.nameAr} dir="rtl" required />
      </Field>
      <Field id="nameEn" label={t("nameEn")}>
        <Input id="nameEn" name="nameEn" defaultValue={values.nameEn} dir="ltr" required />
      </Field>
      <Field id="whatsappNumber" label={t("whatsapp")} hint={t("whatsappHint")}>
        <Input
          id="whatsappNumber"
          name="whatsappNumber"
          type="tel"
          inputMode="tel"
          dir="ltr"
          className="text-start"
          defaultValue={values.whatsappNumber}
          aria-describedby="whatsappNumber-hint"
        />
      </Field>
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
