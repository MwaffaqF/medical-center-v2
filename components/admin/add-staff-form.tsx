"use client";

import { useTranslations } from "next-intl";
import { Field } from "@/components/form/field";
import { FormError } from "@/components/form/form-error";
import { SubmitButton } from "@/components/form/submit-button";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AccessResult } from "@/app/(admin)/a/actions";
import { NativeSelect } from "@/components/ui/native-select";
import { TempPasswordNotice } from "./temp-password-notice";

export function AddStaffForm({ clinicId, action }: { clinicId: string; action: (fd: FormData) => Promise<AccessResult> }) {
  const t = useTranslations("admin.staff");
  const roles = useTranslations("staff.role");
  const { state, pending, onSubmit, reset } = useServerForm(action);
  if (state && "ok" in state) {
    return (
      <div className="flex flex-col gap-3" data-testid="staff-added">
        <TempPasswordNotice email={state.email} password={state.tempPassword} />
        <Button type="button" variant="outline" onClick={reset} className="self-start">
          {t("addAnother")}
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="clinicId" value={clinicId} />
      <Field id="staffName" label={t("name")}>
        <Input id="staffName" name="name" maxLength={100} />
      </Field>
      <Field id="staffEmail" label={t("email")}>
        <Input id="staffEmail" name="email" type="email" dir="ltr" className="text-start" required autoCapitalize="none" />
      </Field>
      <Field id="staffRole" label={t("role")}>
        <NativeSelect id="staffRole" name="role" defaultValue="receptionist">
          <option value="receptionist">{roles("receptionist")}</option>
          <option value="manager">{roles("manager")}</option>
        </NativeSelect>
      </Field>
      <FormError error={state && "error" in state ? state.error : undefined} />
      <SubmitButton pending={pending}>{t("add")}</SubmitButton>
    </form>
  );
}
