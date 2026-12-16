import { ArrowLeft, ArrowRight, CalendarClock, UserRound } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ContactSection, hasContact } from "@/components/site/contact-section";
import { CountUp } from "@/components/site/count-up";
import { DoctorCard } from "@/components/site/doctor-card";
import { doctorCards } from "@/components/site/doctor-cards";
import { dayLabeller } from "@/components/site/day-label";
import { HeroSlider, type Slide } from "@/components/site/hero-slider";
import { SpecialtyTile } from "@/components/site/specialty-tile";
import { isLocale } from "@/i18n/locales";
import { specialtyIcon } from "@/lib/specialty-icons";
import { cn } from "@/lib/utils";
import { findClinicBySlug, findClinicDoctors, findClinicGallery, findClinicSpecialties, localized } from "@/server/clinics/public";
import { findNextFreeTimes } from "@/server/clinics/public-times";
import { clinicPath } from "@/server/routing/urls";
import { clinicPageMetadata } from "@/server/seo/metadata";

export async function generateMetadata({ params }: PageProps<"/c/[clinic]/[locale]">): Promise<Metadata> {
  const { clinic: slug, locale } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale) || clinic.status !== "active") return {};
  return clinicPageMetadata({ clinic, locale, path: "" });
}

/** A "see all" link under a home page section. */
function MoreLink({ href, label, onBand = false }: { href: string; label: string; onBand?: boolean }) {
  return (
    <a
      href={href}
      className={cn(
        "group inline-flex min-h-11 items-center gap-2 self-start rounded-full border px-5 text-sm font-medium transition-colors",
        onBand ? "border-band-foreground/30 hover:bg-band-foreground/10" : "bg-card text-link hover:bg-wash",
      )}
    >
      {label}
      <ArrowLeft aria-hidden className="hidden size-4 transition-transform group-hover:-translate-x-0.5 rtl:block" />
      <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5 rtl:hidden" />
    </a>
  );
}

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

  const page = (path: string) => clinicPath(clinic.slug, `/${locale}${path}`);
  // Day names for the free times: today, tomorrow, then the weekday and date.
  const dayLabel = dayLabeller(locale, clinic.timeZone, { today: t("today"), tomorrow: t("tomorrow") });
  const cards = doctorCards(doctors, nextTimes, {
    locale,
    currency: clinic.currency,
    dayLabel,
    t: {
      price: (price) => t("visitPrice", { price }),
      experience: (count) => t("yearsExperience", { count }),
      next: (day, time) => t("nextFree", { day, time }),
    },
  });
  const upcoming = doctors
    .flatMap((doctor) => {
      const next = nextTimes.get(doctor.id);
      return next ? [{ doctor, next }] : [];
    })
    .sort((a, b) => a.next.startAt - b.next.startAt)
    .slice(0, 3);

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
                      <a href={page(`/doctors/${doctor.slug}`)} className="group flex items-center gap-3 rounded-2xl bg-soft px-3 py-2 text-soft-foreground transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-wash active:scale-[0.98]">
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
              {specialties.map((s, i) => (
                <SpecialtyTile
                  key={s.id}
                  index={i}
                  tone="band"
                  name={pick(s.nameAr, s.nameEn) ?? s.nameAr}
                  description={pick(s.descriptionAr, s.descriptionEn)}
                  icon={specialtyIcon(s)}
                  href={page(`/specialties/${s.slug}`)}
                />
              ))}
            </ul>
            <MoreLink href={page("/specialties")} label={t("allSpecialties")} onBand />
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
              {cards.map((d, i) => (
                <DoctorCard key={d.id} doctor={d} index={i} href={page(`/doctors/${d.slug}`)} />
              ))}
            </ul>
            <MoreLink href={page("/doctors")} label={t("allDoctors")} />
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

      {hasContact(clinic) ? <ContactSection clinic={clinic} locale={locale} /> : null}
    </main>
  );
}
