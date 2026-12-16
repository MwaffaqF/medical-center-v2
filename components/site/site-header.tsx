"use client";

import { CalendarCheck, Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const noSubscribe = () => () => {};
const currentAddress = () => `${window.location.pathname}${window.location.search}`;

export type SiteLink = { href: string; label: string };

type Props = {
  homeHref: string;
  name: string;
  showName: boolean;
  logoUrl: string | null;
  logoDarkUrl: string | null;
  links: SiteLink[];
  bookHref: string;
  localeHref: string;
  otherLocale: string;
  /** This page language's home path; the language switch keeps the visitor on the same page. */
  localeHome: string;
};

/**
 * The clinic website's header: logo or name, the page links, language, theme and Book. It slims
 * once the page scrolls. On phones the links live in a full-screen menu (a modal <dialog>, so focus
 * stays inside and Escape closes it).
 */
export function SiteHeader({ homeHref, name, showName, logoUrl, logoDarkUrl, links, bookHref, localeHref, otherLocale, localeHome }: Props) {
  const t = useTranslations("site");
  const tc = useTranslations("common");
  const [scrolled, setScrolled] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  // The current page (marks its link) and the same page in the other language. The address never
  // changes without a page load here, so there is nothing to subscribe to.
  const here = useSyncExternalStore(noSubscribe, currentAddress, () => null);
  const path = here?.split("?")[0] ?? null;
  const switchHref =
    here && path && (path === localeHome || path.startsWith(`${localeHome}/`)) ? `${localeHref}${here.slice(localeHome.length)}` : localeHref;
  const isCurrent = (href: string) => path !== null && (path === href || path.startsWith(`${href}/`));

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const brand = (
    <a href={homeHref} className="flex min-h-11 min-w-0 items-center gap-3" data-testid="clinic-brand-link">
      {logoUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage */}
          <img
            src={logoUrl}
            alt={showName ? "" : name}
            className={cn("w-auto max-w-44 object-contain transition-[height] duration-300", scrolled ? "h-8" : "h-10", logoDarkUrl && "dark:hidden")}
            data-testid="clinic-logo"
          />
          {logoDarkUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
            <img src={logoDarkUrl} alt={showName ? "" : name} className={cn("hidden w-auto max-w-44 object-contain dark:block", scrolled ? "h-8" : "h-10")} />
          ) : null}
        </>
      ) : null}
      {showName ? <span className="truncate text-lg font-medium text-wash-foreground">{name}</span> : null}
    </a>
  );

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-[background-color,border-color,box-shadow] duration-300",
        scrolled ? "border-border/70 bg-card/70 shadow-[0_8px_30px_-20px_var(--band)] backdrop-blur-xl" : "border-transparent bg-background/40 backdrop-blur-md",
      )}
      data-scrolled={scrolled || undefined}
    >
      <div className={cn("mx-auto flex w-full max-w-6xl items-center gap-4 px-4 transition-[height] duration-300 md:px-6", scrolled ? "h-14" : "h-18")}>
        {brand}
        <nav aria-label={t("menu")} className="ms-auto hidden md:block">
          <ul className="flex items-center gap-1">
            {links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  aria-current={isCurrent(link.href) ? "page" : undefined}
                  className="relative flex min-h-11 items-center rounded-full px-4 text-sm text-foreground/80 transition-colors hover:bg-wash hover:text-wash-foreground aria-[current=page]:bg-wash aria-[current=page]:font-medium aria-[current=page]:text-wash-foreground"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ms-auto flex items-center gap-2 md:ms-0">
          {/* A full page load: the page language and direction live on <html>, above this page. */}
          <a
            href={switchHref}
            hrefLang={otherLocale}
            lang={otherLocale}
            data-testid="locale-switch"
            className="inline-flex h-10 items-center rounded-full px-2 text-sm text-foreground/80 hover:bg-wash hover:text-wash-foreground sm:px-3"
          >
            {tc("switchLanguageTo")}
          </a>
          <ThemeToggle />
          <a
            href={bookHref}
            className="hidden h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-transform hover:-translate-y-px md:inline-flex"
            data-testid="header-book"
          >
            <CalendarCheck aria-hidden className="size-4" />
            {t("book")}
          </a>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full hover:bg-wash md:hidden"
            aria-label={t("openMenu")}
            aria-haspopup="dialog"
            onClick={() => menu.current?.showModal()}
            data-testid="menu-open"
          >
            <Menu aria-hidden className="size-5" />
          </button>
        </div>
      </div>

      <dialog
        ref={menu}
        aria-label={t("menu")}
        className="site-menu m-0 h-dvh max-h-none w-full max-w-none bg-background p-0 text-foreground backdrop:bg-black/40"
        onClick={(e) => {
          // A tap on a link closes the menu (the page then scrolls or opens).
          if ((e.target as HTMLElement).closest("a")) menu.current?.close();
        }}
        data-testid="site-menu"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-18 items-center justify-between gap-4 border-b px-4">
            <span className="truncate text-lg font-medium text-wash-foreground">{name}</span>
            <button
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-full hover:bg-wash"
              aria-label={t("closeMenu")}
              onClick={() => menu.current?.close()}
              autoFocus
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <nav aria-label={t("menu")} className="flex-1 overflow-y-auto px-4 py-6">
            <ul className="flex flex-col gap-1">
              {links.map((link, i) => (
                <li key={link.href} className="site-menu-item" style={{ animationDelay: `${60 + i * 40}ms` }}>
                  <a
                    href={link.href}
                    aria-current={isCurrent(link.href) ? "page" : undefined}
                    className="flex min-h-14 items-center rounded-2xl px-4 text-2xl font-light hover:bg-wash hover:text-wash-foreground aria-[current=page]:bg-wash aria-[current=page]:text-wash-foreground"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex flex-col gap-3 border-t p-4">
            <a href={bookHref} className="flex h-13 items-center justify-center gap-2 rounded-full bg-accent text-base font-medium text-accent-foreground">
              <CalendarCheck aria-hidden className="size-5" />
              {t("book")}
            </a>
          </div>
        </div>
      </dialog>
    </header>
  );
}
