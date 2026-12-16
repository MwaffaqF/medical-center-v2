import { ChevronLeft, ChevronRight } from "lucide-react";

export type Crumb = { href: string; label: string };

/**
 * The top of an inner website page: the way back (breadcrumbs), the title and a one-line intro,
 * on the clinic's soft wash.
 */
export function PageHeading({
  crumbs,
  title,
  intro,
  label,
  icon,
  children,
}: {
  crumbs: Crumb[];
  title: string;
  intro?: string | null;
  label: string;
  /** Shown before the title (a specialty's icon, a doctor's portrait). */
  icon?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-wash">
      <span aria-hidden className="blob blob-a blob-wash opacity-50" style={{ insetBlockStart: "-6rem", insetInlineEnd: "-4rem" }} />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-8 pb-12 md:px-6 md:pt-12 md:pb-16">
        <nav aria-label={label}>
          <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {crumbs.map((c) => (
              <li key={c.href} className="flex items-center gap-1">
                <a href={c.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:text-wash-foreground hover:underline">
                  {c.label}
                </a>
                <ChevronLeft aria-hidden className="hidden size-4 rtl:block" />
                <ChevronRight aria-hidden className="size-4 rtl:hidden" />
              </li>
            ))}
            <li aria-current="page" className="truncate text-wash-foreground">
              {title}
            </li>
          </ol>
        </nav>
        <div className="hero-rise flex flex-col gap-3" style={{ animationDelay: "80ms" }}>
          {icon}
          <h1 className="text-4xl leading-tight font-light text-balance text-wash-foreground md:text-5xl">{title}</h1>
          {intro ? <p className="max-w-[60ch] text-lg text-muted-foreground">{intro}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}
