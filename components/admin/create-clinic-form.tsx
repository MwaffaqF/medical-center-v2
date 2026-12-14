"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Input } from "@/components/ui/input";
import type { AccessResult } from "@/lib/form-state";
import { TempPasswordNotice } from "@/components/members/temp-password-notice";

/** Creates a clinic and its first manager. `clinicsPath` is the console's clinic list address. */
export function CreateClinicForm({ action, clinicsPath, addressExample }: { action: (fd: FormData) => Promise<AccessResult>; clinicsPath: string; addressExample: string }) {
  const t = useTranslations("admin.clinics");
  const { state, pending, onSubmit } = useServerForm(action);
  if (state && "ok" in state) {
    return (
      <div className="flex flex-col gap-4" data-testid="clinic-created">
        <p className="text-lg">{t("created")}</p>
        <TempPasswordNotice email={state.email} password={state.tempPassword} />
        <Link href={`${clinicsPath}/${state.clinicId}`} className="text-link underline-offset-4 hover:underline">
          {t("openClinic")}
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Field id="nameAr" label={t("nameAr")}>
        <Input id="nameAr" name="nameAr" dir="rtl" required maxLength={120} />
      </Field>
      <Field id="nameEn" label={t("nameEn")} hint={t("optional")}>
        <Input id="nameEn" name="nameEn" dir="ltr" maxLength={120} aria-describedby="nameEn-hint" />
      </Field>
      <Field id="slug" label={t("slug")} hint={t("slugHint", { example: addressExample })}>
        <Input id="slug" name="slug" dir="ltr" className="text-start" required maxLength={40} autoCapitalize="none" spellCheck={false} aria-describedby="slug-hint" />
      </Field>
      <fieldset className="flex flex-col gap-4 border-t pt-4">
        <legend className="pb-2 font-medium">{t("firstManager")}</legend>
        <Field id="managerName" label={t("managerName")}>
          <Input id="managerName" name="managerName" required maxLength={100} />
        </Field>
        <Field id="managerEmail" label={t("managerEmail")} hint={t("managerEmailHint")}>
          <Input id="managerEmail" name="managerEmail" type="email" dir="ltr" className="text-start" required autoCapitalize="none" aria-describedby="managerEmail-hint" />
        </Field>
      </fieldset>
      <FormError error={state && "error" in state ? state.error : undefined} />
      <SubmitButton pending={pending}>{t("create")}</SubmitButton>
    </form>
  );
}
