"use client";

import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FormError } from "@/components/form/form-error";
import { useServerForm } from "@/components/form/use-server-form";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form-state";
import { TimePicker, type FreeTimesAction, type PickerDoctor } from "./time-picker";

/** The panel's "Move to another time": same booking type, any doctor offering it. */
export function MoveForm({
  id,
  doctors,
  initial,
  bookingType,
  actions,
}: {
  id: string;
  doctors: PickerDoctor[];
  initial: { doctorId: string; date: string };
  bookingType: "visit" | "revisit" | "session";
  actions: { freeTimes: FreeTimesAction; move: (fd: FormData) => Promise<FormState> };
}) {
  const t = useTranslations("reception.move");
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState(false);
  const { state, pending, onSubmit, reset } = useServerForm(async (fd: FormData) => {
    const result = await actions.move(fd);
    if (result?.ok) {
      setOpen(false);
      setMoved(true);
    }
    return result;
  });
  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => {
            reset();
            setMoved(false);
            setOpen(true);
          }}
          data-testid="move-open"
        >
          <CalendarClock aria-hidden />
          {t("open")}
        </Button>
        {moved ? (
          <p role="status" className="text-sm text-success">
            {t("done")}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-xl border p-4" data-testid="move-form">
      <input type="hidden" name="id" value={id} />
      <TimePicker doctors={doctors} initial={initial} freeTimes={actions.freeTimes} excludeId={id} fixedType={bookingType} idPrefix="move" />
      <FormError error={state?.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="brand" disabled={pending} data-testid="move-save">
          {t("save")}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
