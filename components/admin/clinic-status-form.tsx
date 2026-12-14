"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@/components/form/form-error";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormState } from "@/lib/form-state";

type Action = (fd: FormData) => Promise<FormState>;

/** Suspend (with a reason) or reactivate a clinic. */
export function ClinicStatusForm({ clinicId, status, suspend, reactivate }: { clinicId: string; status: "active" | "suspended"; suspend: Action; reactivate: Action }) {
  const t = useTranslations("admin.clinic");
  const { state, pending, onSubmit } = useServerForm(status === "active" ? suspend : reactivate);
  return (
    <form
      onSubmit={(event) => {
        if (status === "active" && !window.confirm(t("suspendConfirm"))) {
          event.preventDefault();
          return;
        }
        onSubmit(event);
      }}
      className="flex flex-col gap-3"
      noValidate
    >
      <input type="hidden" name="clinicId" value={clinicId} />
      {status === "active" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="reason">{t("suspendReason")}</Label>
          <Input id="reason" name="reason" required maxLength={500} />
        </div>
      ) : null}
      <FormError error={state?.error} />
      <Button type="submit" variant={status === "active" ? "destructive" : "default"} disabled={pending} className="self-start">
        {status === "active" ? t("suspend") : t("reactivate")}
      </Button>
    </form>
  );
}
