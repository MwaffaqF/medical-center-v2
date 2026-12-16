import { CalendarPlus, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CheckMark } from "@/components/booking/check-mark";
import { isLocale } from "@/i18n/locales";
import { formatMoney } from "@/lib/money";
import { whatsappUrl } from "@/lib/phone";
import { zonedParts } from "@/lib/time";
import { findBookingConfirmation } from "@/server/booking/book";
import { BOOKING_COOKIE } from "@/server/booking/cookie";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { clinicPath } from "@/server/routing/urls";

export const metadata: Metadata = { robots: { index: false } };

/** The confirmation page, shown only to the browser that just booked (its cookie holds the appointment). */
export default async function BookingDone({ params }: PageProps<"/c/[clinic]/[locale]/book/done">) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const t = await getTranslations("booking");
  const id = (await cookies()).get(BOOKING_COOKIE)?.value;
  const booking = id && /^[a-z0-9]{10,40}$/.test(id) ? await findBookingConfirmation(clinic.id, id) : null;
  const book = clinicPath(clinic.slug, `/${locale}/book`);
  const home = clinicPath(clinic.slug, `/${locale}`);

  if (!booking) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center" data-testid="booking-done-missing">
        <p className="text-muted-foreground">{t("doneMissing")}</p>
        <a href={book} className="inline-flex h-12 items-center rounded-full bg-primary px-6 font-medium text-primary-foreground">
          {t("title")}
        </a>
      </main>
    );
  }

  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const { date, time } = zonedParts(booking.startAt, clinic.timeZone);
  const day = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
  const when = `${day}${locale === "ar" ? "، " : ", "}${time}`;
  const doctor = localized(locale, booking.doctor.nameAr, booking.doctor.nameEn);
  const type = t(`types.${booking.bookingType}`);
  const whatsapp = clinic.whatsappPhone ?? null;
  const message = t("whatsappText", { type, doctor, when, code: booking.referenceCode, name: booking.patientName });

  return (
    <main className="relative isolate flex flex-1 flex-col overflow-x-clip">
      <span aria-hidden className="blob blob-a blob-wash" style={{ insetBlockStart: "2rem" }} />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 pt-10 pb-28 md:pb-16">
        <section className="flex flex-col items-center gap-4 rounded-[2rem] border bg-card p-6 text-center shadow-[0_18px_40px_-28px_var(--band)] sm:p-8" data-testid="booking-done">
          <CheckMark />
          <h1 className="text-3xl font-light text-wash-foreground">{t("doneTitle")}</h1>
          <p className="max-w-prose text-muted-foreground">{t("doneBody")}</p>
          <p className="flex flex-col items-center gap-1">
            <span className="text-sm text-muted-foreground">{t("summary.code")}</span>
            <span dir="ltr" className="rounded-2xl bg-soft px-5 py-2 font-mono text-2xl font-medium tracking-widest text-soft-foreground" data-testid="booking-code">
              {booking.referenceCode}
            </span>
          </p>
          <dl className="grid w-full gap-3 rounded-3xl bg-muted/60 p-4 text-start sm:grid-cols-2">
            <div className="flex flex-col">
              <dt className="text-xs text-muted-foreground">{t("summary.doctor")}</dt>
              <dd className="font-medium">{doctor}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-xs text-muted-foreground">{t("summary.type")}</dt>
              <dd className="font-medium">{type}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-xs text-muted-foreground">{t("summary.when")}</dt>
              <dd className="font-medium" data-testid="booking-when">
                {when}
              </dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-xs text-muted-foreground">{t("summary.price")}</dt>
              <dd className="font-medium">{booking.price === null ? t("askPrice") : formatMoney(booking.price, clinic.currency, locale)}</dd>
            </div>
          </dl>
          <p className="text-sm text-muted-foreground">{t("payNote")}</p>
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            {whatsapp ? (
              <a href={whatsappUrl(whatsapp, message)} target="_blank" rel="noopener" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 font-medium text-[#08361b]" data-testid="booking-whatsapp">
                <MessageCircle aria-hidden className="size-5" />
                {t("whatsapp")}
              </a>
            ) : null}
            <a href={clinicPath(clinic.slug, `/${locale}/book/calendar`)} download={`appointment-${booking.referenceCode}.ics`} className="inline-flex h-12 items-center justify-center gap-2 rounded-full border bg-card px-5 font-medium" data-testid="booking-ics">
              <CalendarPlus aria-hidden className="size-5" />
              {t("addToCalendar")}
            </a>
          </div>
        </section>
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
          <a href={book} className="min-h-11 content-center font-medium text-link underline-offset-4 hover:underline">
            {t("bookAnother")}
          </a>
          <a href={home} className="min-h-11 content-center text-muted-foreground underline-offset-4 hover:underline">
            {t("backHome")}
          </a>
        </div>
      </div>
    </main>
  );
}
