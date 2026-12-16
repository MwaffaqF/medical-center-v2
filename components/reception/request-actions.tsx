"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey, FormState } from "@/lib/form-state";

type Action = (fd: FormData) => Promise<FormState>;

/** One request's follow-up: WhatsApp (logged), contacted, decline or reopen. */
export function RequestActions({
  id,
  status,
  whatsappUrl,
  actions,
}: {
  id: string;
  status: "new" | "contacted" | "converted" | "declined";
  whatsappUrl: string | null;
  actions: { setStatus: Action; logMessage: Action };
}) {
  const t = useTranslations("reception.requests");
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  const run = (fn: Action, extra: Record<string, string> = {}) =>
    start(async () => {
      setError(undefined);
      const fd = new FormData();
      fd.set("id", id);
      for (const [k, v] of Object.entries(extra)) fd.set(k, v);
      const result = await fn(fd);
      if (result?.error) setError(result.error);
    });
  if (status === "converted") return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {whatsappUrl && status !== "declined" ? (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => run(actions.logMessage)}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-wash"
            data-testid="request-whatsapp"
          >
            <MessageCircle aria-hidden className="size-4 text-success" />
            {t("whatsapp")}
          </a>
        ) : null}
        {status === "new" ? (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(actions.setStatus, { status: "contacted" })}>
            {t("contacted")}
          </Button>
        ) : null}
        {status === "declined" ? (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(actions.setStatus, { status: "new" })}>
            {t("reopen")}
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={pending} onClick={() => run(actions.setStatus, { status: "declined" })} data-testid="request-decline">
            {t("decline")}
          </Button>
        )}
      </div>
      <FormError error={error} />
    </div>
  );
}
