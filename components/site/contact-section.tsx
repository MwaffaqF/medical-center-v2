import { MapPin, MessageCircle, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { whatsappUrl } from "@/lib/phone";
import type { PublicClinic } from "@/server/clinics/public";

/** True when the clinic has anything to show in the contact section. */
export function hasContact(clinic: PublicClinic): boolean {
  return Boolean(clinic.phone || clinic.whatsappPhone || clinic.addressAr || clinic.addressEn || clinic.mapUrl || clinic.openingHoursAr || clinic.openingHoursEn);
}

/**
 * Call and WhatsApp buttons, then the phone, opening hours and address with the map link.
 * `heading` false leaves the title to the page (the contact page has its own heading).
 */
export async function ContactSection({ clinic, locale, heading = true }: { clinic: PublicClinic; locale: Locale; heading?: boolean }) {
  const t = await getTranslations("clinic");
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const address = pick(clinic.addressAr, clinic.addressEn);
  const hours = pick(clinic.openingHoursAr, clinic.openingHoursEn);
  return (
    <section id="contact" aria-labelledby={heading ? "contact-title" : undefined} aria-label={heading ? undefined : t("contactTitle")} className="py-16 md:py-24" data-testid="clinic-contact">
      <div data-reveal className="mx-auto grid w-full max-w-6xl gap-10 px-4 md:grid-cols-2 md:px-6">
        <div className="flex flex-col gap-5">
          {heading ? (
            <h2 id="contact-title" className="text-3xl font-light text-wash-foreground md:text-4xl">
              {t("contactTitle")}
            </h2>
          ) : null}
          <p className="text-muted-foreground">{t("contactIntro")}</p>
          <div className="flex flex-wrap gap-3">
            {clinic.phone ? (
              <a href={`tel:${clinic.phone}`} className="inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 font-medium text-accent-foreground">
                <Phone aria-hidden className="size-4" />
                {t("callNow")}
              </a>
            ) : null}
            {clinic.whatsappPhone ? (
              <a
                href={whatsappUrl(clinic.whatsappPhone)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center gap-2 rounded-full border bg-card px-6 font-medium hover:bg-wash"
                data-testid="clinic-whatsapp"
              >
                <MessageCircle aria-hidden className="size-4" />
                {t("whatsapp")}
              </a>
            ) : null}
          </div>
        </div>
        <dl className="grid gap-6 rounded-[1.75rem] border bg-card p-6 sm:grid-cols-2">
          {clinic.phone ? (
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">{t("phone")}</dt>
              <dd>
                <a href={`tel:${clinic.phone}`} dir="ltr" className="text-link underline-offset-4 hover:underline">
                  {clinic.phone}
                </a>
              </dd>
            </div>
          ) : null}
          {hours ? (
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">{t("hours")}</dt>
              <dd className="whitespace-pre-line" data-testid="clinic-hours">
                {hours}
              </dd>
            </div>
          ) : null}
          {address || clinic.mapUrl ? (
            <div className="flex flex-col gap-1 sm:col-span-2">
              <dt className="text-sm text-muted-foreground">{t("address")}</dt>
              <dd className="flex flex-col gap-1">
                {address ? <span>{address}</span> : null}
                {clinic.mapUrl ? (
                  <a href={clinic.mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 self-start text-link underline-offset-4 hover:underline">
                    <MapPin aria-hidden className="size-4" />
                    {t("map")}
                  </a>
                ) : null}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
    </section>
  );
}
