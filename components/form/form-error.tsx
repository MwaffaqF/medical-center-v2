"use client";

import { CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ErrorKey } from "@/lib/form-state";

/** Translated error for a failed action; announced to screen readers. */
export function FormError({ error }: { error?: ErrorKey }) {
  const t = useTranslations("errors");
  return (
    <div role="alert" aria-live="polite" className="empty:hidden">
      {error ? (
        <p className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{t(error)}</span>
        </p>
      ) : null}
    </div>
  );
}
