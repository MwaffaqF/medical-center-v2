import { CalendarCheck, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";

/** Phones only: a booking bar fixed to the bottom of the screen, with a call button when there is a phone. */
export async function BookingBar({ bookHref, phone }: { bookHref: string; phone: string | null }) {
  const t = await getTranslations("site");
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden" data-testid="booking-bar">
      <div className="flex gap-2">
        <a href={bookHref} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-accent font-medium text-accent-foreground">
          <CalendarCheck aria-hidden className="size-5" />
          {t("book")}
        </a>
        {phone ? (
          <a href={`tel:${phone}`} aria-label={t("call")} className="flex size-12 items-center justify-center rounded-full border bg-card text-link">
            <Phone aria-hidden className="size-5" />
          </a>
        ) : null}
      </div>
    </div>
  );
}
