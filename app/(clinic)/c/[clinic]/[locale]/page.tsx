import { UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ThemeToggle } from "@/components/theme-toggle";
import { isLocale } from "@/i18n/locales";
import { formatMoney } from "@/lib/money";
import { whatsappUrl } from "@/lib/phone";
import { SpecialtyIcon } from "@/components/specialty-icon";
import { specialtyIcon } from "@/lib/specialty-icons";
import { findClinicBySlug, findClinicDoctors, findClinicGallery, findClinicSpecialties, localized } from "@/server/clinics/public";
import { clinicPath } from "@/server/routing/urls";

/** Clinic website home (a shell until Plan 4 builds the real website). */
export default async function ClinicHome({ params }: PageProps<"/c/[clinic]/[locale]">) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const t = await getTranslations();
  const other = locale === "ar" ? "en" : "ar";
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const tagline = pick(clinic.taglineAr, clinic.taglineEn);
  const about = pick(clinic.aboutAr, clinic.aboutEn);
  const address = pick(clinic.addressAr, clinic.addressEn);
  const hours = pick(clinic.openingHoursAr, clinic.openingHoursEn);
  const [gallery, specialties, doctors] = await Promise.all([findClinicGallery(clinic.id), findClinicSpecialties(clinic.id), findClinicDoctors(clinic.id)]);
  const showName = clinic.showNameWithLogo || !clinic.logoUrl;
  const hasContact = Boolean(clinic.phone || clinic.whatsappPhone || address || clinic.mapUrl || hours);
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <a href={clinicPath(clinic.slug, `/${locale}`)} className="flex min-h-11 items-center gap-3" data-testid="clinic-brand-link">
            {clinic.logoUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage */}
                <img
                  src={clinic.logoUrl}
                  alt={showName ? "" : name}
                  className={clinic.logoDarkUrl ? "h-10 w-auto max-w-44 object-contain dark:hidden" : "h-10 w-auto max-w-44 object-contain"}
                  data-testid="clinic-logo"
                />
                {clinic.logoDarkUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
                  <img src={clinic.logoDarkUrl} alt={showName ? "" : name} className="hidden h-10 w-auto max-w-44 object-contain dark:block" />
                ) : null}
              </>
            ) : null}
            {showName ? <span className="text-lg font-medium">{name}</span> : null}
          </a>
          <div className="flex items-center gap-2">
            {/* A full page load: the page language and direction live on <html>, above this page. */}
            <a
              href={clinicPath(clinic.slug, `/${other}`)}
              hrefLang={other}
              lang={other}
              data-testid="locale-switch"
              className="inline-flex h-9 items-center rounded-md border border-input bg-card px-3 text-sm hover:bg-muted"
            >
              {t("common.switchLanguageTo")}
            </a>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-10">
        {clinic.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
          <img src={clinic.coverUrl} alt="" fetchPriority="high" className="aspect-[2/1] w-full rounded-2xl bg-muted object-cover sm:aspect-[21/8]" data-testid="clinic-cover" />
        ) : null}
        <section className="flex flex-col gap-3">
          <h1 className="text-3xl text-balance">{name}</h1>
          {tagline ? (
            <p className="text-xl font-light text-muted-foreground" data-testid="clinic-tagline">
              {tagline}
            </p>
          ) : null}
          {about ? <p className="max-w-[65ch] leading-relaxed whitespace-pre-line">{about}</p> : null}
          <p className="text-sm text-muted-foreground">{t("clinic.comingSoon")}</p>
        </section>
        {specialties.length > 0 ? (
          <section aria-labelledby="specialties-title" className="flex flex-col gap-4" data-testid="clinic-specialties">
            <h2 id="specialties-title" className="text-xl">
              {t("clinic.specialtiesTitle")}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {specialties.map((s) => {
                const description = pick(s.descriptionAr, s.descriptionEn);
                return (
                  <li key={s.id} className="flex gap-3 rounded-xl border bg-card p-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-link">
                      <SpecialtyIcon icon={specialtyIcon(s)} className="size-5" />
                    </span>
                    <div className="flex flex-col gap-1">
                      <h3 className="font-medium">{pick(s.nameAr, s.nameEn)}</h3>
                      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {doctors.length > 0 ? (
          <section aria-labelledby="doctors-title" className="flex flex-col gap-4" data-testid="clinic-doctors">
            <h2 id="doctors-title" className="text-xl">
              {t("clinic.doctorsTitle")}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {doctors.map((d) => {
                const title = pick(d.titleAr, d.titleEn);
                return (
                  <li key={d.id} className="flex items-center gap-4 rounded-xl border bg-card p-4" data-testid={`clinic-doctor-${d.slug}`}>
                    <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground">
                      {d.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
                        <img src={d.photoUrl} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <UserRound aria-hidden className="size-8" />
                      )}
                    </span>
                    <div className="flex flex-col gap-0.5">
                      <h3 className="font-medium">{pick(d.nameAr, d.nameEn)}</h3>
                      {title ? <p className="text-sm">{title}</p> : null}
                      {d.primarySpecialty ? <p className="text-sm text-link">{pick(d.primarySpecialty.nameAr, d.primarySpecialty.nameEn)}</p> : null}
                      {d.visitPrice !== null ? (
                        <p className="text-sm" data-testid="clinic-doctor-price">
                          {t("clinic.visitPrice", { price: formatMoney(d.visitPrice, clinic.currency, locale) })}
                        </p>
                      ) : null}
                      {d.yearsExperience ? <p className="text-sm text-muted-foreground">{t("clinic.yearsExperience", { count: d.yearsExperience })}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {gallery.length > 0 ? (
          <section aria-labelledby="gallery-title" className="flex flex-col gap-4" data-testid="clinic-gallery">
            <h2 id="gallery-title" className="text-xl">
              {t("clinic.galleryTitle")}
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {gallery.map((photo) => {
                const caption = pick(photo.captionAr, photo.captionEn);
                return (
                  <li key={photo.id}>
                    <figure className="flex flex-col gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage */}
                      <img src={photo.url} alt={caption ?? ""} width={photo.width} height={photo.height} loading="lazy" className="aspect-square w-full rounded-xl bg-muted object-cover" />
                      {caption ? <figcaption className="text-sm text-muted-foreground">{caption}</figcaption> : null}
                    </figure>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {hasContact ? (
          <section aria-labelledby="contact-title" className="flex flex-col gap-4" data-testid="clinic-contact">
            <h2 id="contact-title" className="text-xl">
              {t("clinic.contactTitle")}
            </h2>
            <dl className="grid gap-6 sm:grid-cols-2">
              {clinic.phone || clinic.whatsappPhone ? (
                <div className="flex flex-col gap-2">
                  <dt className="text-sm text-muted-foreground">{t("clinic.phone")}</dt>
                  <dd className="flex flex-wrap gap-2">
                    {clinic.phone ? (
                      <a href={`tel:${clinic.phone}`} dir="ltr" className="inline-flex min-h-11 items-center rounded-md border px-3 hover:bg-muted">
                        {clinic.phone}
                      </a>
                    ) : null}
                    {clinic.whatsappPhone ? (
                      <a
                        href={whatsappUrl(clinic.whatsappPhone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center rounded-md border px-3 hover:bg-muted"
                        data-testid="clinic-whatsapp"
                      >
                        {t("clinic.whatsapp")}
                      </a>
                    ) : null}
                  </dd>
                </div>
              ) : null}
              {address || clinic.mapUrl ? (
                <div className="flex flex-col gap-2">
                  <dt className="text-sm text-muted-foreground">{t("clinic.address")}</dt>
                  <dd className="flex flex-col gap-1">
                    {address ? <span>{address}</span> : null}
                    {clinic.mapUrl ? (
                      <a href={clinic.mapUrl} target="_blank" rel="noopener noreferrer" className="self-start text-link underline-offset-4 hover:underline">
                        {t("clinic.map")}
                      </a>
                    ) : null}
                  </dd>
                </div>
              ) : null}
              {hours ? (
                <div className="flex flex-col gap-2">
                  <dt className="text-sm text-muted-foreground">{t("clinic.hours")}</dt>
                  <dd className="whitespace-pre-line" data-testid="clinic-hours">
                    {hours}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        ) : null}
      </main>
    </div>
  );
}
