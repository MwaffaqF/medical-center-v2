import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { isLocale } from "@/i18n/locales";
import { findBookingConfirmation } from "@/server/booking/book";
import { BOOKING_COOKIE } from "@/server/booking/cookie";
import { buildIcs } from "@/server/booking/ics";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { env } from "@/server/env";

/** "Add to calendar": the .ics file of the appointment this browser just booked. */
export async function GET(_request: Request, { params }: RouteContext<"/c/[clinic]/[locale]/book/calendar">) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  const id = (await cookies()).get(BOOKING_COOKIE)?.value;
  if (!clinic || !isLocale(locale) || !id || !/^[a-z0-9]{10,40}$/.test(id)) return new Response(null, { status: 404 });
  const booking = await findBookingConfirmation(clinic.id, id);
  if (!booking) return new Response(null, { status: 404 });
  const t = await getTranslations({ locale, namespace: "booking" });
  const doctor = localized(locale, booking.doctor.nameAr, booking.doctor.nameEn);
  const ics = buildIcs({
    uid: `${booking.referenceCode}.${clinic.slug}@${env.ROOT_DOMAIN.replace(/:\d+$/, "")}`,
    startAt: booking.startAt,
    endAt: booking.endAt,
    title: t("calendarTitle", { type: t(`types.${booking.bookingType}`), doctor, clinic: localized(locale, clinic.nameAr, clinic.nameEn) }),
    description: t("calendarDetails", { code: booking.referenceCode }),
    location: locale === "en" ? clinic.addressEn || clinic.addressAr : clinic.addressAr || clinic.addressEn,
  });
  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="appointment-${booking.referenceCode}.ics"`,
      "cache-control": "private, no-store",
    },
  });
}
