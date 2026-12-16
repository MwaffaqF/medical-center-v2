"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { StatusAction } from "@/lib/appointments";
import type { ErrorKey, FormState } from "@/lib/form-state";

/** The queue's one-tap next step (confirm, check in, complete). Errors show under the button. */
export function QuickAction({ id, name, label, action }: { id: string; name: StatusAction; label: string; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("errors");
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant={name === "confirm" ? "brand" : "outline"}
        disabled={pending}
        aria-busy={pending}
        data-testid={`queue-${name}`}
        onClick={() =>
          start(async () => {
            setError(undefined);
            const fd = new FormData();
            fd.set("id", id);
            fd.set("action", name);
            const result = await action(fd);
            if (result?.error) setError(result.error);
          })
        }
      >
        {label}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}
