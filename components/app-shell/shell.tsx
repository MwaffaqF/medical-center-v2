import type { ReactNode } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { LocaleSwitch } from "@/components/locale-switch";
import { RevealObserver } from "@/components/reveal-observer";
import { ThemeToggle } from "@/components/theme-toggle";
import { StaffMenuButton, StaffSidebarNav, type StaffNavGroup } from "@/components/app-shell/nav";

type Props = {
  /** The name shown at the top of the menu, and in the top bar on phones. */
  name: string;
  /** A short line under the name (e.g. "Clinic dashboard"). */
  subtitle: string;
  /** Logo or initial tile. */
  mark: ReactNode;
  groups: StaffNavGroup[];
  home: string;
  labels: { nav: string; open: string; close: string };
  section: "admin" | "staff";
  /** Optional buttons at the start of the top bar's controls (e.g. the notification bell). */
  actions?: ReactNode;
  /** Optional row under the top bar (e.g. the clinic switch). */
  below?: ReactNode;
  children: ReactNode;
};

/**
 * The signed-in layout shared by the clinic dashboard and the platform console: a side menu on
 * wide screens, a menu button on phones, and a frosted top bar with language, theme and sign-out.
 */
export function AppShell({ name, subtitle, mark, groups, home, labels, section, actions, below, children }: Props) {
  const brand = (
    <span className="flex min-w-0 items-center gap-3">
      {mark}
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate font-medium">{name}</span>
        <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
      </span>
    </span>
  );
  return (
    <div className="flex min-h-full flex-1">
      <RevealObserver />
      <aside className="sticky top-0 hidden h-dvh w-68 shrink-0 flex-col gap-7 overflow-y-auto border-e bg-card px-3 py-5 lg:flex">
        <div className="px-2">{brand}</div>
        <StaffSidebarNav groups={groups} home={home} label={labels.nav} />
      </aside>
      <div className="relative isolate flex min-w-0 flex-1 flex-col">
        {/* A soft wash of the brand colour behind the top of every page. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 bg-gradient-to-b from-wash to-transparent" />
        <header className="sticky top-0 z-30 border-b border-border/60 bg-background/70 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-2 px-4 lg:px-8">
            <StaffMenuButton groups={groups} home={home} clinicName={name} labels={labels} />
            <div className="min-w-0 flex-1 lg:hidden">{brand}</div>
            <div className="hidden flex-1 lg:block" />
            <div className="flex items-center gap-2">
              {actions}
              <LocaleSwitch compact />
              <ThemeToggle />
              <SignOutButton section={section} compact />
            </div>
          </div>
          {below ? <div className="border-t border-border/60 px-4 py-2 lg:px-8">{below}</div> : null}
        </header>
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-8 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

/** The logo, or the name's first letter on the brand colour. */
export function NameMark({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  return logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- the clinic's own uploaded logo
    <img src={logoUrl} alt="" className="size-10 shrink-0 rounded-2xl bg-card object-contain" />
  ) : (
    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-band text-lg font-medium text-band-foreground shadow-sm">
      {name.trim().charAt(0)}
    </span>
  );
}
