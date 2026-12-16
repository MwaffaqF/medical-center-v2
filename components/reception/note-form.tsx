"use client";

import { useTranslations } from "next-intl";
import { useServerForm } from "@/components/form/use-server-form";
import { FormError } from "@/components/form/form-error";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { INTERNAL_NOTE_MAX } from "@/lib/appointments";
import type { FormState } from "@/lib/form-state";

/** Reception's own note on an appointment (administrative only). */
export function NoteForm({ id, note, action }: { id: string; note: string | null; action: (fd: FormData) => Promise<FormState> }) {
  const t = useTranslations("reception.panel");
  const { state, pending, onSubmit } = useServerForm(action);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid="note-form">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="internal-note" className="sr-only">
        {t("noteTitle")}
      </label>
      <Textarea id="internal-note" name="note" defaultValue={note ?? ""} maxLength={INTERNAL_NOTE_MAX} aria-describedby="internal-note-help" />
      <p id="internal-note-help" className="text-xs text-muted-foreground">
        {t("noteHelp")}
      </p>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending}>
          {t("saveNote")}
        </Button>
        {state?.ok && !pending ? (
          <span role="status" className="text-sm text-success">
            {t("saved")}
          </span>
        ) : null}
      </div>
      <FormError error={state?.error} />
    </form>
  );
}
