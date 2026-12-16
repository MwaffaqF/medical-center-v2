import { CalendarClock, MapPin, MessageCircle, Phone, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CountUp } from "@/components/site/count-up";
import { HeroSlider, type Slide } from "@/components/site/hero-slider";
import { SpecialtyIcon } from "@/components/specialty-icon";
import { isLocale } from "@/i18n/locales";
import { formatMoney } from "@/lib/money";
import { whatsappUrl } from "@/lib/phone";
import { specialtyIcon } from "@/lib/specialty-icons";
import { cn } from "@/lib/utils";
import { addDays, todayIn } from "@/lib/time";
import { findClinicBySlug, findClinicDoctors, findClinicGallery, findClinicSpecialties, localized } from "@/server/clinics/public";
import { findNextFreeTimes } from "@/server/clinics/public-times";

/** Clinic website home: the arch hero with the next free times, specialties on the brand band, doctors, about and contact. */
export default async function ClinicHome({ params }: PageProps<"/c/[clinic]/[locale]">) {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const t = await getTranslations("clinic");
  const name = localized(locale, clinic.nameAr, clinic.nameEn);
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const tagline = pick(clinic.taglineAr, clinic.taglineEn);
  const about = pick(clinic.aboutAr, clinic.aboutEn);
  const address = pick(clinic.addressAr, clinic.addressEn);
  const hours = pick(clinic.openingHoursAr, clinic.openingHoursEn);
  const [gallery, specialties, doctors, nextTimes] = await Promise.all([
    findClinicGallery(clinic.id),
    findClinicSpecialties(clinic.id),
    findClinicDoctors(clinic.id),
    findNextFreeTimes(clinic.id),
  ]);

  const slides: Slide[] = [
    ...(clinic.coverUrl ? [{ url: clinic.coverUrl, width: null, height: null, caption: null }] : []),
    ...gallery.map((g) => ({ url: g.url, width: g.width, height: g.height, caption: pick(g.captionAr, g.captionEn) })),
  ];

  // Day names for the free times: today, tomorrow, then the weekday and date.
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const today = todayIn(clinic.timeZone);
  const weekday = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const dayLabel = (date: string) => (date === today ? t("today") : date === addDays(today, 1) ? t("tomorrow") : weekday.format(new Date(`${date}T12:00:00Z`)));
  const upcoming = doctors
    .flatMap((doctor) => {
      const next = nextTimes.get(doctor.id);
      return next ? [{ doctor, next }] : [];
    })
    .sort((a, b) => a.next.startAt - b.next.startAt)
    .slice(0, 3);

  const hasContact = Boolean(clinic.phone || clinic.whatsappPhone || address || clinic.mapUrl || hours);

  return (
    <main className="flex flex-1 flex-col">
      {/* Hero: the arch with the clinic's photos, the name, and the next real free times. */}
      <section className="relative isolate overflow-hidden">
        <span aria-hidden className="blob blob-a blob-wash" style={{ insetBlockStart: "3rem" }} />
        <span aria-hidden className="blob blob-b" style={{ insetBlockEnd: "-4rem" }} />
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-6 pb-16 md:grid-cols-[1.1fr_1fr] md:gap-16 md:px-6 md:pt-10 md:pb-24">
          <div className="flex flex-col gap-6 text-center md:text-start">
            <h1 className="hero-rise text-5xl leading-[1.05] font-medium tracking-tight text-balance text-wash-foreground sm:text-6xl lg:text-7xl" style={{ animationDelay: "500ms" }}>
              {name}
            </h1>
            {tagline ? (
              <p className="hero-rise text-xl font-light text-muted-foreground sm:text-2xl" style={{ animationDelay: "620ms" }} data-testid="clinic-tagline">
                {tagline}
              </p>
            ) : null}

            <div className="hero-rise flex flex-col gap-3 rounded-[1.75rem] border bg-card/80 p-4 text-start shadow-[0_18px_40px_-24px_var(--band)] backdrop-blur-md" style={{ animationDelay: "760ms" }} data-testid="next-times">
              <p className="flex items-center gap-2 text-sm font-medium text-wash-foreground">
                {upcoming.length > 0 ? <span aria-hidden className="live-dot" /> : <CalendarClock aria-hidden className="size-4" />}
                {t("nextTitle")}
              </p>
              {upcoming.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {upcoming.map(({ doctor, next }) => (
                    <li key={doctor.id}>
                      <a href={`#doctor-${doctor.slug}`} className="group flex items-center gap-3 rounded-2xl bg-soft px-3 py-2 text-soft-foreground transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-wash active:scale-[0.98]">
                        <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-card">
                          {doctor.photoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
                            <img src={doctor.photoUrl} alt="" className="size-full object-cover" />
                          ) : (
                            <UserRound aria-hidden className="size-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium">{pick(doctor.nameAr, doctor.nameEn)}</span>
                        <span className="shrink-0 text-sm">
                          {dayLabel(next.date)}{" "}
                          <span dir="ltr" className="font-medium tabular-nums">
                            {next.time}
                          </span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t("nextNone")}</p>
              )}
            </div>

            {clinic.statsYears || clinic.statsPatients ? (
              <dl className="hero-rise flex justify-center gap-10 md:justify-start" style={{ animationDelay: "900ms" }} data-testid="clinic-stats">
                {clinic.statsYears ? (
                  <div className="flex flex-col">
                    <dt className="order-2 text-sm text-muted-foreground">{t("statsYears", { count: clinic.statsYears })}</dt>
                    <dd className="order-1 text-4xl font-light text-wash-foreground">
                      <CountUp value={clinic.statsYears} locale={locale} />
                    </dd>
                  </div>
                ) : null}
                {clinic.statsPatients ? (
                  <div className="flex flex-col">
                    <dt className="order-2 text-sm text-muted-foreground">{t("statsPatients", { count: clinic.statsPatients })}</dt>
                    <dd className="order-1 text-4xl font-light text-wash-foreground">
                      <CountUp value={clinic.statsPatients} locale={locale} />+
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
          </div>

          <div className="relative mx-auto w-[min(100%-2rem,20rem)] sm:w-full sm:max-w-sm md:max-w-md">
            {/* A second arch in the brand colour sits behind the photos, offset towards the reading end. */}
            <div aria-hidden className="arch absolute inset-0 translate-x-3 translate-y-3 bg-band sm:translate-x-5 sm:translate-y-5 rtl:-translate-x-3 sm:rtl:-translate-x-5" />
            <div className="arch arch-open relative aspect-[4/5] overflow-hidden bg-wash">
              {slides.length > 0 ? (
                <HeroSlider slides={slides} labels={{ previous: t("sliderPrevious"), next: t("sliderNext"), show: t("sliderShow"), region: t("sliderRegion") }} />
              ) : (
                <div className="flex size-full items-center justify-center bg-gradient-to-b from-wash to-soft">
                  {clinic.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
                    <img src={clinic.logoUrl} alt="" className="w-1/2 object-contain opacity-90" />
                  ) : (
                    <span aria-hidden className="text-[9rem] leading-none font-light text-wash-foreground/70">
                      {name.replace(/^(عيادة|مركز)\s+/, "").slice(0, 1)}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {specialties.length > 0 ? (
        <section id="specialties" aria-labelledby="specialties-title" className="bg-band py-16 text-band-foreground md:py-20" data-testid="clinic-specialties">
          <div data-reveal className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 md:px-6">
            <div className="flex flex-col gap-2">
              <h2 id="specialties-title" className="text-3xl font-light md:text-4xl">
                {t("specialtiesTitle")}
              </h2>
              <p className="opacity-80">{t("specialtiesIntro")}</p>
            </div>
            <ul
              className={cn(
                "swipe-row -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0",
                // Four across, unless three across fills the rows better (no single tile left on its own).
                specialties.length % 3 !== 0 && specialties.length % 4 !== 1 && "lg:grid-cols-4",
              )}
            >
              {specialties.map((s, i) => {
                const description = pick(s.descriptionAr, s.descriptionEn);
                return (
                  <li
                    key={s.id}
                    data-reveal
                    style={{ "--reveal-delay": `${i * 70}ms` } as React.CSSProperties}
                    className="group flex w-64 shrink-0 flex-col gap-4 rounded-[1.5rem] border border-band-foreground/15 bg-band-foreground/[0.06] p-5 transition-[transform,background-color] duration-300 hover:-translate-y-1 hover:bg-band-foreground/[0.12] md:w-auto"
                  >
                    <span className="flex size-12 items-center justify-center rounded-t-full rounded-b-xl bg-band-foreground/12 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
                      <SpecialtyIcon icon={specialtyIcon(s)} className="size-6" />
                    </span>
                    <div className="flex flex-col gap-1.5">
                      <h3 className="text-lg font-medium">{pick(s.nameAr, s.nameEn)}</h3>
                      {description ? <p className="text-sm leading-relaxed opacity-80">{description}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ) : null}

      {doctors.length > 0 ? (
        <section id="doctors" aria-labelledby="doctors-title" className="py-16 md:py-24" data-testid="clinic-doctors">
          <div data-reveal className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 md:px-6">
            <div className="flex flex-col gap-2">
              <h2 id="doctors-title" className="text-3xl font-light text-wash-foreground md:text-4xl">
                {t("doctorsTitle")}
              </h2>
              <p className="text-muted-foreground">{t("doctorsIntro")}</p>
            </div>
            <ul className="swipe-row -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
              {doctors.map((d, i) => {
                const title = pick(d.titleAr, d.titleEn);
                const next = nextTimes.get(d.id);
                return (
                  <li
                    key={d.id}
                    id={`doctor-${d.slug}`}
                    data-reveal
                    style={{ "--reveal-delay": `${i * 80}ms` } as React.CSSProperties}
                    className="group flex w-64 shrink-0 scroll-mt-24 flex-col items-center gap-4 rounded-[1.75rem] border bg-card p-6 text-center transition-[transform,box-shadow] duration-300 hover:-translate-y-1.5 hover:shadow-[0_24px_48px_-28px_var(--band)] sm:w-auto"
                    data-testid={`clinic-doctor-${d.slug}`}
                  >
                    <span className="flex size-28 items-center justify-center overflow-hidden rounded-full bg-soft text-soft-foreground ring-4 ring-wash ring-offset-2 ring-offset-card">
                      {d.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
                        <img src={d.photoUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-110" />
                      ) : (
                        <UserRound aria-hidden className="size-10" />
                      )}
                    </span>
                    <div className="flex flex-col gap-1">
                      <h3 className="text-lg font-medium">{pick(d.nameAr, d.nameEn)}</h3>
                      {title ? <p className="text-sm">{title}</p> : null}
                      {d.primarySpecialty ? <p className="text-sm text-link">{pick(d.primarySpecialty.nameAr, d.primarySpecialty.nameEn)}</p> : null}
                    </div>
                    <div className="mt-auto flex w-full flex-col gap-1 border-t pt-4 text-sm">
                      {d.visitPrice !== null ? (
                        <p data-testid="clinic-doctor-price">{t("visitPrice", { price: formatMoney(d.visitPrice, clinic.currency, locale) })}</p>
                      ) : null}
                      {d.yearsExperience ? <p className="text-muted-foreground">{t("yearsExperience", { count: d.yearsExperience })}</p> : null}
                      {next ? (
                        <p className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-soft px-3 py-1.5 text-soft-foreground" data-testid="clinic-doctor-next">
                          <span aria-hidden className="live-dot" />
                          {t("nextFree", { day: dayLabel(next.date), time: next.time })}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ) : null}

      {about ? (
        <section aria-labelledby="about-title" className="bg-wash py-16 md:py-20">
          <div data-reveal className="mx-auto grid w-full max-w-6xl gap-6 px-4 md:grid-cols-[1fr_2fr] md:px-6">
            <h2 id="about-title" className="text-3xl font-light text-wash-foreground md:text-4xl">
              {t("aboutTitle")}
            </h2>
            <p className="max-w-[65ch] text-lg leading-loose whitespace-pre-line">{about}</p>
          </div>
        </section>
      ) : null}

      {hasContact ? (
        <section id="contact" aria-labelledby="contact-title" className="py-16 md:py-24" data-testid="clinic-contact">
          <div data-reveal className="mx-auto grid w-full max-w-6xl gap-10 px-4 md:grid-cols-2 md:px-6">
            <div className="flex flex-col gap-5">
              <h2 id="contact-title" className="text-3xl font-light text-wash-foreground md:text-4xl">
                {t("contactTitle")}
              </h2>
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
      ) : null}
    </main>
  );
}
