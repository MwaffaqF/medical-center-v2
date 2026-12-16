"use client";

import { Merge } from "lucide-react";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import type { ErrorKey, FormState } from "@/lib/form-state";

/** Merges one possible duplicate into the patient shown, after a confirmation. */
export function MergeButton({ keepId, removeId, label, confirm, action }: { keepId: string; removeId: string; label: string; confirm: string; action: (fd: FormData) => Promise<FormState> }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorKey>();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        data-testid={`merge-${removeId}`}
        onClick={() => {
          if (!window.confirm(confirm)) return;
          start(async () => {
            const fd = new FormData();
            fd.set("keepId", keepId);
            fd.set("removeId", removeId);
            const result = await action(fd);
            if (result?.error) setError(result.error);
          });
        }}
      >
        <Merge aria-hidden />
        {label}
      </Button>
      <FormError error={error} />
    </div>
  );
}
