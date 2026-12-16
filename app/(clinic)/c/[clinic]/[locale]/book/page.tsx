import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BookingFlow, type FlowDoctor } from "@/components/booking/booking-flow";
import { isLocale } from "@/i18n/locales";
import { formatMoney } from "@/lib/money";
import { bookableDoctors } from "@/server/booking/catalog";
import { turnstileSiteKey } from "@/server/booking/guard";
import { findClinicBySlug, localized } from "@/server/clinics/public";
import { clinicPath } from "@/server/routing/urls";
import { bookAction, loadMonthAction, requestAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/c/[clinic]/[locale]/book">): Promise<Metadata> {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "booking" });
  return { title: `${t("title")} · ${localized(locale, clinic.nameAr, clinic.nameEn)}`, description: t("intro") };
}

/** Online booking: doctor, type, day, time, details, confirm (Plan 4, Slice 7). `?doctor={id}` starts with that doctor chosen. */
export default async function BookPage({ params, searchParams }: PageProps<"/c/[clinic]/[locale]/book">) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const t = await getTranslations("booking");
  const doctorParam = (await searchParams).doctor;
  const rows = await bookableDoctors(clinic.id);
  const doctors: FlowDoctor[] = rows.map((d) => ({
    id: d.id,
    name: localized(locale, d.nameAr, d.nameEn),
    title: d.titleAr ? localized(locale, d.titleAr, d.titleEn) : null,
    specialty: d.specialty ? localized(locale, d.specialty.nameAr, d.specialty.nameEn) : null,
    photoUrl: d.photoUrl,
    services: d.services.map((s) => ({
      bookingType: s.bookingType,
      durationMinutes: s.durationMinutes,
      price: s.price === null ? null : formatMoney(s.price, clinic.currency, locale),
    })),
  }));

  // The clinic comes from the address, so the actions are bound to it here.
  const loadMonth = loadMonthAction.bind(null, clinic.slug);
  const book = bookAction.bind(null, clinic.slug);
  const request = requestAction.bind(null, clinic.slug);

  return (
    <main className="relative isolate flex flex-1 flex-col overflow-x-clip">
      <span aria-hidden className="blob blob-a blob-wash" style={{ insetBlockStart: "2rem" }} />
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-6 pb-28 md:px-6 md:pt-10 md:pb-16">
        <div className="flex flex-col gap-2">
          <h1 className="hero-rise text-4xl font-light tracking-tight text-wash-foreground sm:text-5xl">{t("title")}</h1>
          <p className="hero-rise max-w-prose text-muted-foreground" style={{ animationDelay: "120ms" }}>
            {t("intro")}
          </p>
        </div>
        <BookingFlow
          doctors={doctors}
          initialDoctorId={typeof doctorParam === "string" ? doctorParam : null}
          locale={locale}
          privacyHref={clinicPath(clinic.slug, `/${locale}/privacy`)}
          siteKey={turnstileSiteKey()}
          actions={{ loadMonth, book, request }}
        />
      </div>
    </main>
  );
}
