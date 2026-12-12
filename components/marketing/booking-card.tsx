import { getTranslations } from "next-intl/server";

const SLOTS = ["10:00", "10:30", "11:00", "11:30", "12:00", "12:30"];
const PICKED = "11:00";

/**
 * The page's one moving element: a booking screen inside the arch frame of the clinic websites.
 * On load one time is picked and the confirm button appears (globals.css: mc-pick, mc-rise); with
 * reduced motion the final state shows at once. Illustration only, so it is hidden from screen
 * readers behind one label.
 */
export async function BookingCard() {
  const t = await getTranslations("marketing.card");
  return (
    <figure className="mx-auto w-full max-w-[19rem]" aria-label={t("label")} role="img">
      <div
        aria-hidden
        className="flex flex-col gap-5 border bg-card px-6 pt-20 pb-6 shadow-[0_1px_0_var(--border)] [border-start-start-radius:999px] [border-start-end-radius:999px] rounded-b-[1.25rem]"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="grid size-16 place-items-center rounded-full border bg-muted text-xl font-light text-muted-foreground">
            {t("doctor").replace(/^(د\.|Dr\.)\s*/, "").charAt(0)}
          </div>
          <div>
            <p className="font-medium">{t("doctor")}</p>
            <p className="text-sm text-muted-foreground">{t("specialty")}</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 border-t pt-4">
          <p className="text-sm">{t("day")}</p>
          <ul className="grid grid-cols-3 gap-2" dir="ltr">
            {SLOTS.map((slot) => (
              <li
                key={slot}
                className={
                  slot === PICKED
                    ? "mc-pick rounded-md border py-2 text-center text-sm tabular-nums"
                    : "rounded-md border py-2 text-center text-sm tabular-nums text-muted-foreground"
                }
              >
                {slot}
              </li>
            ))}
          </ul>
        </div>
        <p className="mc-rise rounded-md bg-accent py-3 text-center text-sm font-medium text-accent-foreground">{t("confirm")}</p>
      </div>
    </figure>
  );
}
