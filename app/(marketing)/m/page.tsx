import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, FileLock2, MessageCircle, ShieldCheck, Smartphone } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { BookingCard } from "@/components/marketing/booking-card";
import { SectionShell } from "@/components/section-shell";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { whatsappUrl } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { DEMO_CLINIC } from "@/lib/demo";
import { findClinicBySlug } from "@/server/clinics/public";
import { getPlatformSettings } from "@/server/platform/settings";
import { clinicUrl, sectionUrl } from "@/server/routing/urls";

// Hidden from search engines until the platform's name is chosen (design §16, Q3).
export async function generateMetadata(): Promise<Metadata> {
  const [settings, locale] = await Promise.all([getPlatformSettings(), getLocale()]);
  return { title: localized(locale as Locale, settings.nameAr, settings.nameEn), robots: { index: false, follow: false } };
}

const GETS = ["site", "booking", "dashboard", "alerts", "branding", "languages"] as const;
const TEAM = ["today", "calendar", "requests", "patients", "whatsapp", "cash"] as const;
const FAQ = ["skills", "app", "twoClinics", "medical", "start"] as const;
const TRUST = [
  { key: "separate", Icon: ShieldCheck },
  { key: "noMedical", Icon: FileLock2 },
  { key: "light", Icon: Smartphone },
] as const;

const sectionClass = "flex flex-col gap-8 border-t py-14 md:py-20";
const h2Class = "text-2xl font-light md:text-3xl";

export default async function MarketingPage() {
  const [t, locale, settings, demo] = await Promise.all([
    getTranslations("marketing"),
    getLocale() as Promise<Locale>,
    getPlatformSettings(),
    findClinicBySlug(DEMO_CLINIC.slug),
  ]);
  const name = localized(locale, settings.nameAr, settings.nameEn);
  const whatsapp = settings.whatsappNumber ? whatsappUrl(settings.whatsappNumber, t("whatsappText", { name })) : null;
  const demoUrl = demo && demo.status === "active" ? clinicUrl(demo.slug, `/${locale}`) : null;

  const whatsappButton = whatsapp ? (
    <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "lg" }))} data-testid="whatsapp-contact">
      <MessageCircle aria-hidden />
      {t("whatsapp")}
    </a>
  ) : null;

  return (
    <SectionShell title={name}>
      <section className="grid items-center gap-12 pb-14 md:grid-cols-[1.15fr_1fr] md:pb-20">
        <div className="flex flex-col gap-6">
          <h1 className="max-w-[18ch] text-4xl leading-[1.15] font-light text-balance md:text-[3.5rem]">{t("hero.title")}</h1>
          <p className="max-w-[46ch] text-lg leading-relaxed text-muted-foreground">{t("hero.pitch")}</p>
          <div className="flex flex-wrap gap-3">
            {whatsappButton}
            {demoUrl ? (
              <a href={demoUrl} className={cn(buttonVariants({ size: "lg", variant: whatsapp ? "outline" : "default" }))}>
                {t("demoLink")}
              </a>
            ) : null}
          </div>
        </div>
        <BookingCard />
      </section>

      <section className={sectionClass} aria-labelledby="gets">
        <h2 id="gets" className={h2Class}>
          {t("gets.title")}
        </h2>
        <dl className="grid gap-x-12 sm:grid-cols-2">
          {GETS.map((key) => (
            <div key={key} className="flex flex-col gap-1 border-b py-5">
              <dt className="font-medium">{t(`gets.${key}.title`)}</dt>
              <dd className="max-w-[52ch] leading-relaxed text-muted-foreground">{t(`gets.${key}.body`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={sectionClass} aria-labelledby="steps">
        <h2 id="steps" className={h2Class}>
          {t("steps.title")}
        </h2>
        <ol className="grid gap-8 md:grid-cols-3">
          {(["1", "2", "3"] as const).map((n) => (
            <li key={n} className="flex gap-4 md:flex-col">
              <span aria-hidden className="text-5xl leading-none font-extralight text-link tabular-nums">
                {n}
              </span>
              <p className="max-w-[30ch] pt-1 text-lg leading-relaxed">{t(`steps.${n}`)}</p>
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground">{t("steps.note")}</p>
      </section>

      <section className={sectionClass} aria-labelledby="team">
        <h2 id="team" className={h2Class}>
          {t("team.title")}
        </h2>
        <dl className="grid gap-x-12 sm:grid-cols-2 lg:grid-cols-3">
          {TEAM.map((key) => (
            <div key={key} className="flex flex-col gap-1 border-b py-5">
              <dt className="font-medium">{t(`team.${key}.title`)}</dt>
              <dd className="leading-relaxed text-muted-foreground">{t(`team.${key}.body`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={sectionClass} aria-labelledby="trust">
        <h2 id="trust" className={h2Class}>
          {t("trust.title")}
        </h2>
        <ul className="grid gap-6 md:grid-cols-3">
          {TRUST.map(({ key, Icon }) => (
            <li key={key} className="flex items-start gap-3">
              <Icon aria-hidden className="mt-1 size-5 shrink-0 text-link" strokeWidth={1.5} />
              <p className="leading-relaxed">{t(`trust.${key}`)}</p>
            </li>
          ))}
        </ul>
      </section>

      {demoUrl ? (
        <section className={sectionClass} aria-labelledby="demo">
          <div className="flex flex-col gap-6 rounded-[1.25rem] border bg-card p-6 md:flex-row md:items-center md:justify-between md:p-10">
            <div className="flex flex-col gap-2">
              <h2 id="demo" className={h2Class}>
                {t("demo.title")}
              </h2>
              <p className="max-w-[48ch] leading-relaxed text-muted-foreground">{t("demo.body")}</p>
            </div>
            <a href={demoUrl} className={cn(buttonVariants({ size: "lg", variant: "outline" }), "shrink-0")} data-testid="demo-link">
              {t("demo.button")}
            </a>
          </div>
        </section>
      ) : null}

      <section className={sectionClass} aria-labelledby="faq">
        <h2 id="faq" className={h2Class}>
          {t("faq.title")}
        </h2>
        <div className="flex max-w-3xl flex-col">
          {FAQ.map((key) => (
            <details key={key} className="group border-b">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
                {t(`faq.${key}.q`)}
                <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <p className="max-w-[60ch] pb-5 leading-relaxed text-muted-foreground">{t(`faq.${key}.a`)}</p>
            </details>
          ))}
        </div>
      </section>

      <section className={cn(sectionClass, "items-start")} aria-labelledby="closing">
        <h2 id="closing" className="text-3xl font-light md:text-5xl">
          {t("closing.title")}
        </h2>
        <p className="max-w-[46ch] text-lg leading-relaxed text-muted-foreground">{whatsapp ? t("closing.body") : t("closing.bodyNoContact")}</p>
        {whatsappButton ??
          (demoUrl ? (
            <a href={demoUrl} className={cn(buttonVariants({ size: "lg" }))}>
              {t("demoLink")}
            </a>
          ) : null)}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t pt-8 text-sm text-muted-foreground">
        <p>
          © {new Date().getFullYear()} {name}
        </p>
        <Link href={sectionUrl("staff", "/login")} className="underline-offset-4 hover:text-foreground hover:underline">
          {t("footer.staffSignIn")}
        </Link>
      </footer>
    </SectionShell>
  );
}
