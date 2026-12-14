"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * Shows a new temporary password once, for the owner to pass on by hand. It is not stored anywhere
 * readable: leaving the page loses it (a new reset makes another).
 */
export function TempPasswordNotice({ email, password }: { email: string; password: string | null }) {
  const t = useTranslations("members.access");
  const [copied, setCopied] = useState(false);
  if (!password) {
    return (
      <p role="status" className="rounded-md border bg-muted p-3 text-sm">
        {t("existingAccount", { email })}
      </p>
    );
  }
  return (
    <div role="status" className="flex flex-col gap-2 rounded-md border border-primary/40 bg-muted p-3 text-sm">
      <p>{t("newAccount", { email })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span dir="ltr" className="rounded bg-card px-2 py-1 font-mono text-base font-bold select-all" data-testid="temp-password">
          {password}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void navigator.clipboard?.writeText(password).then(() => setCopied(true));
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? t("copied") : t("copy")}
        </Button>
      </div>
      <p className="text-muted-foreground">{t("onceOnly")}</p>
    </div>
  );
}
