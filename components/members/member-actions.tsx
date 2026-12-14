"use client";

import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey, FormState, ResetResult } from "@/lib/form-state";
import { NativeSelect } from "@/components/ui/native-select";
import { TempPasswordNotice } from "./temp-password-notice";

type Member = { id: string; role: string; isActive: boolean; name: string; email: string };
type Actions = {
  setRole: (fd: FormData) => Promise<FormState>;
  setActive: (fd: FormData) => Promise<FormState>;
  resetPassword: (fd: FormData) => Promise<ResetResult>;
};
/** Which controls this viewer may use on this member (the server checks again). */
type Allowed = { role: boolean; active: boolean; reset: boolean };

/** Role, active switch and password reset for one clinic member. */
export function MemberActions({
  clinicId,
  member,
  actions,
  allowed = { role: true, active: true, reset: true },
}: {
  clinicId: string;
  member: Member;
  actions: Actions;
  allowed?: Allowed;
}) {
  const t = useTranslations("members");
  const roles = useTranslations("staff.role");
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  const [temp, setTemp] = useState<string>();

  const form = (extra: Record<string, string>) => {
    const fd = new FormData();
    fd.set("clinicId", clinicId);
    fd.set("memberId", member.id);
    for (const [k, v] of Object.entries(extra)) fd.set(k, v);
    return fd;
  };
  const run = (fn: () => Promise<FormState | ResetResult>) =>
    start(async () => {
      setError(undefined);
      const result = await fn();
      if (result && "error" in result && result.error) setError(result.error);
      if (result && "tempPassword" in result) setTemp(result.tempPassword);
    });

  return (
    <div className="flex flex-col gap-2">
      {allowed.role || allowed.active || allowed.reset ? (
        <div className="flex flex-wrap items-center gap-2">
          {allowed.role ? (
            <>
              <label className="sr-only" htmlFor={`role-${member.id}`}>
                {t("roleFor", { name: member.name })}
              </label>
              <NativeSelect
                id={`role-${member.id}`}
                value={member.role === "doctor" ? "receptionist" : member.role}
                disabled={pending}
                onChange={(e) => run(() => actions.setRole(form({ role: e.target.value })))}
              >
                <option value="receptionist">{roles("receptionist")}</option>
                <option value="manager">{roles("manager")}</option>
              </NativeSelect>
            </>
          ) : null}
          {allowed.active ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => run(() => actions.setActive(form({ active: member.isActive ? "0" : "1" })))}
            >
              {member.isActive ? t("deactivate") : t("reactivate")}
            </Button>
          ) : null}
          {allowed.reset ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => {
                if (window.confirm(t("resetConfirm", { name: member.name }))) run(() => actions.resetPassword(form({})));
              }}
            >
              <KeyRound aria-hidden />
              {t("resetPassword")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {temp ? <TempPasswordNotice email={member.email} password={temp} /> : null}
      <FormError error={error} />
    </div>
  );
}
