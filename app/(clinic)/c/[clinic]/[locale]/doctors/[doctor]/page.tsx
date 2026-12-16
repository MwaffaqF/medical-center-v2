import { CalendarCheck, Clock, Languages, UserRound } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { dayLabeller } from "@/components/site/day-label";
import { JsonLd } from "@/components/site/json-ld";
import { PageHeading } from "@/components/site/page-heading";
import { isLocale } from "@/i18n/locales";
import { isDoctorLanguage } from "@/lib/doctor-languages";
import { formatMoney } from "@/lib/money";
import { findClinicBySlug, findClinicDoctor, localized } from "@/server/clinics/public";
import { findDoctorFreeTimes } from "@/server/clinics/public-times";
import { clinicPath, clinicUrl } from "@/server/routing/urls";
import { breadcrumbJsonLd, physicianJsonLd } from "@/server/seo/json-ld";
import { clinicPageMetadata } from "@/server/seo/metadata";

type Props = PageProps<"/c/[clinic]/[locale]/doctors/[doctor]">;

/** Free-time days shown on the profile; the booking page shows the whole month. */
const FREE_DAYS = 3;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { clinic: slug, locale, doctor: doctorSlug } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale) || clinic.status !== "active") return {};
  const doctor = await findClinicDoctor(clinic.id, doctorSlug);
  if (!doctor) return {};
  const t = await getTranslations({ locale, namespace: "clinic" });
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const name = localized(locale, doctor.nameAr, doctor.nameEn);
  const lead = [pick(doctor.titleAr, doctor.titleEn), ...doctor.specialties.map((s) => localized(locale, s.nameAr, s.nameEn))].filter(Boolean).join(" · ");
  const description = [lead, pick(doctor.bioAr, doctor.bioEn) ?? t("doctorIntro", { clinic: localized(locale, clinic.nameAr, clinic.nameEn) })].filter(Boolean).join(". ");
  return clinicPageMetadata({ clinic, locale, path: `/doctors/${doctor.slug}`, title: name, description, image: doctor.photoUrl });
}

/** A doctor's profile: bio, qualifications, languages, specialties, booking types with price and length, and coming free times. */
export default async function DoctorPage({ params }: Props) {
  const { clinic: slug, locale, doctor: doctorSlug } = await params;
  const clinic = await findClinicBySlug(slug);
  if (!clinic || !isLocale(locale)) notFound();
  const doctor = await findClinicDoctor(clinic.id, doctorSlug);
  if (!doctor) notFound();
  const [t, ts, tl, times] = await Promise.all([getTranslations("clinic"), getTranslations("site"), getTranslations("languages"), findDoctorFreeTimes(clinic.id, doctor.id, 40)]);
  const pick = (ar: string | null, en: string | null) => (locale === "en" ? en || ar : ar || en);
  const page = (path: string) => clinicPath(clinic.slug, `/${locale}${path}`);
  const name = localized(locale, doctor.nameAr, doctor.nameEn);
  const title = pick(doctor.titleAr, doctor.titleEn);
  const bio = pick(doctor.bioAr, doctor.bioEn);
  const qualifications = (pick(doctor.qualificationsAr, doctor.qualificationsEn) ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const languages = doctor.languages.filter(isDoctorLanguage);
  const dayLabel = dayLabeller(locale, clinic.timeZone, { today: t("today"), tomorrow: t("tomorrow") });
  const days: { date: string; times: string[] }[] = [];
  for (const slot of times) {
    const last = days[days.length - 1];
    if (last?.date === slot.date) last.times.push(slot.time);
    else if (days.length < FREE_DAYS) days.push({ date: slot.date, times: [slot.time] });
    else break;
  }
  // Agreed with the booking workstream: the booking page starts with this doctor chosen.
  const bookHref = clinicPath(clinic.slug, `/${locale}/book?doctor=${encodeURIComponent(doctor.id)}`);

  return (
    <main className="flex flex-1 flex-col">
      <JsonLd
        data={[
          physicianJsonLd(doctor, clinic, locale),
          breadcrumbJsonLd([
            { name: ts("nav.home"), url: clinicUrl(clinic.slug, `/${locale}`) },
            { name: t("doctorsTitle"), url: clinicUrl(clinic.slug, `/${locale}/doctors`) },
            { name, url: clinicUrl(clinic.slug, `/${locale}/doctors/${doctor.slug}`) },
          ]),
        ]}
      />
      <PageHeading
        label={ts("breadcrumbs")}
        crumbs={[
          { href: page(""), label: ts("nav.home") },
          { href: page("/doctors"), label: t("doctorsTitle") },
        ]}
        title={name}
        intro={[title, doctor.yearsExperience ? t("yearsExperience", { count: doctor.yearsExperience }) : null].filter(Boolean).join(" · ") || null}
        icon={
          <span className="flex size-32 items-center justify-center overflow-hidden rounded-full bg-soft text-soft-foreground ring-4 ring-card ring-offset-2 ring-offset-wash md:size-40">
            {doctor.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
              <img src={doctor.photoUrl} alt="" className="size-full object-cover" data-testid="doctor-photo" />
            ) : (
              <UserRound aria-hidden className="size-12" />
            )}
          </span>
        }
      >
        {doctor.specialties.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label={t("profile.specialties")} data-testid="doctor-specialties">
            {doctor.specialties.map((s) => (
              <li key={s.id}>
                <a href={page(`/specialties/${s.slug}`)} className="inline-flex min-h-11 items-center rounded-full border bg-card px-4 text-sm text-link hover:bg-soft">
                  {localized(locale, s.nameAr, s.nameEn)}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </PageHeading>

      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 md:grid-cols-[1.5fr_1fr] md:px-6 md:py-16">
        <div className="flex flex-col gap-10">
          {bio ? (
            <section aria-labelledby="doctor-about" className="flex flex-col gap-3" data-testid="doctor-bio">
              <h2 id="doctor-about" className="text-2xl font-light text-wash-foreground">
                {t("profile.about")}
              </h2>
              <p className="max-w-[65ch] text-lg leading-loose whitespace-pre-line">{bio}</p>
            </section>
          ) : null}
          {qualifications.length > 0 ? (
            <section aria-labelledby="doctor-qualifications" className="flex flex-col gap-3" data-testid="doctor-qualifications">
              <h2 id="doctor-qualifications" className="text-2xl font-light text-wash-foreground">
                {t("profile.qualifications")}
              </h2>
              <ul className="flex flex-col gap-2">
                {qualifications.map((q, i) => (
                  <li key={i} className="flex gap-3">
                    <span aria-hidden className="mt-2.5 size-2 shrink-0 rounded-t-full rounded-b-sm bg-band" />
                    <span>{q}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {languages.length > 0 ? (
            <section aria-labelledby="doctor-languages" className="flex flex-col gap-3" data-testid="doctor-languages">
              <h2 id="doctor-languages" className="flex items-center gap-2 text-2xl font-light text-wash-foreground">
                <Languages aria-hidden className="size-5" />
                {t("profile.languages")}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {languages.map((code) => (
                  <li key={code} className="rounded-full bg-soft px-4 py-1.5 text-sm text-soft-foreground">
                    {tl(code)}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-6 self-start rounded-t-[3rem] rounded-b-[1.75rem] border bg-card p-6 shadow-[0_24px_48px_-32px_var(--band)] md:sticky md:top-24">
          {doctor.services.length > 0 ? (
            <section aria-labelledby="doctor-types" className="flex flex-col gap-3" data-testid="doctor-types">
              <h2 id="doctor-types" className="text-lg font-medium">
                {t("profile.types")}
              </h2>
              <ul className="flex flex-col divide-y">
                {doctor.services.map((s) => (
                  <li key={s.bookingType} className="flex items-center justify-between gap-4 py-3">
                    <span className="flex flex-col">
                      <span className="font-medium">{t(`bookingTypes.${s.bookingType}`)}</span>
                      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Clock aria-hidden className="size-3.5" />
                        {t("profile.minutes", { count: s.durationMinutes })}
                      </span>
                    </span>
                    <span className={s.price !== null ? "font-medium" : "text-sm text-muted-foreground"}>
                      {s.price !== null ? formatMoney(s.price, clinic.currency, locale) : t("profile.askPrice")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="doctor-times" className="flex flex-col gap-3" data-testid="doctor-times">
            <h2 id="doctor-times" className="flex items-center gap-2 text-lg font-medium">
              {days.length > 0 ? <span aria-hidden className="live-dot" /> : null}
              {t("profile.freeTimes")}
            </h2>
            {days.length > 0 ? (
              <>
                <dl className="flex flex-col gap-3">
                  {days.map((day) => (
                    <div key={day.date} className="flex flex-col gap-2">
                      <dt className="text-sm text-muted-foreground">{dayLabel(day.date)}</dt>
                      <dd>
                        <ul className="flex flex-wrap gap-1.5">
                          {day.times.slice(0, 8).map((time) => (
                            <li key={time} dir="ltr" className="rounded-full bg-soft px-3 py-1 text-sm font-medium text-soft-foreground tabular-nums">
                              {time}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="text-sm text-muted-foreground">{t("profile.freeTimesHint")}</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("profile.freeTimesNone")}</p>
            )}
          </section>

          <a
            href={bookHref}
            className="flex h-13 items-center justify-center gap-2 rounded-full bg-accent px-6 font-medium text-accent-foreground transition-transform hover:-translate-y-px active:scale-[0.98]"
            data-testid="doctor-book"
          >
            <CalendarCheck aria-hidden className="size-5" />
            {t("profile.book", { name })}
          </a>
        </aside>
      </div>
    </main>
  );
}
