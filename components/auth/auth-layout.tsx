import type { ReactNode } from "react";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * Sign-in and password screens: a coloured welcome panel (beside the form on wide screens, a band
 * above it on phones) with slowly drifting shapes, and the form on a calm card.
 */
export function AuthLayout({ platform, title, body, children, actions }: { platform: string; title: string; body: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="grid min-h-dvh flex-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative isolate flex flex-col justify-between gap-10 overflow-hidden bg-band px-6 py-8 text-band-foreground sm:px-10 lg:py-12">
        <span aria-hidden className="blob blob-a" />
        <span aria-hidden className="blob blob-b" />
        <p className="flex items-center gap-3 font-medium">
          <span aria-hidden className="flex size-10 items-center justify-center rounded-2xl bg-white/15 text-lg">
            {platform.trim().charAt(0)}
          </span>
          {platform}
        </p>
        <div className="hero-rise flex max-w-md flex-col gap-3" style={{ animationDelay: "120ms" }}>
          <p className="text-3xl leading-tight font-light text-balance sm:text-4xl lg:text-5xl">{title}</p>
          <p className="text-base opacity-85">{body}</p>
        </div>
        <span aria-hidden className="hidden lg:block" />
      </aside>
      <div className="flex flex-col">
        <div className="flex items-center justify-end gap-2 px-4 py-4 sm:px-8">
          {actions}
          <LocaleSwitch compact />
          <ThemeToggle />
        </div>
        <main className="flex flex-1 items-start justify-center px-4 pb-12 sm:px-8 lg:items-center">
          <div className="hero-rise w-full max-w-md rounded-3xl border bg-card p-6 shadow-lg sm:p-8" style={{ animationDelay: "220ms" }}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
