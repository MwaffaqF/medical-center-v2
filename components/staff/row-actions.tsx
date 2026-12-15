"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey, FormState } from "@/lib/form-state";

type Action = (fd: FormData) => Promise<FormState>;

/** Order, show/hide and delete for one row of a dashboard list (the server checks every step). */
export function RowActions({
  id,
  label,
  first,
  last,
  active,
  actions,
  confirmDelete,
}: {
  id: string;
  label: string;
  first: boolean;
  last: boolean;
  active: boolean;
  actions: { move: Action; setActive: Action; remove?: Action };
  confirmDelete: string;
}) {
  const t = useTranslations("staff.content");
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  const run = (fn: Action, extra: Record<string, string>) =>
    start(async () => {
      setError(undefined);
      const fd = new FormData();
      fd.set("id", id);
      for (const [k, v] of Object.entries(extra)) fd.set(k, v);
      const result = await fn(fd);
      if (result?.error) setError(result.error);
    });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="icon" disabled={pending || first} onClick={() => run(actions.move, { direction: "up" })} aria-label={`${t("moveUp")}: ${label}`}>
          <ArrowUp aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon" disabled={pending || last} onClick={() => run(actions.move, { direction: "down" })} aria-label={`${t("moveDown")}: ${label}`}>
          <ArrowDown aria-hidden />
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => run(actions.setActive, { active: active ? "0" : "1" })}>
          {active ? t("hide") : t("show")}
        </Button>
        {actions.remove ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={pending}
            onClick={() => {
              if (window.confirm(confirmDelete)) run(actions.remove!, {});
            }}
          >
            {t("delete")}
          </Button>
        ) : null}
      </div>
      <FormError error={error} />
    </div>
  );
}
