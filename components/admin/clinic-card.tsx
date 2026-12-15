import { Users } from "lucide-react";
import Link from "next/link";
import { bestText, HEX_COLOR } from "@/lib/brand-colors";
import { cn } from "@/lib/utils";

export type ClinicCardData = {
  href: string;
  name: string;
  host: string;
  status: "active" | "suspended";
  statusLabel: string;
  staffLabel: string;
  createdLabel: string;
  brandPrimary: string | null;
  logoUrl: string | null;
};

const FALLBACK = "#0F766E";

/** One clinic in the console: its own colour across the top, logo or initial, status and staff. */
export function ClinicCard({ clinic, index = 0 }: { clinic: ClinicCardData; index?: number }) {
  // Only plain #RRGGBB values reach the page (they are checked when saved too).
  const colour = clinic.brandPrimary && HEX_COLOR.test(clinic.brandPrimary) ? clinic.brandPrimary : FALLBACK;
  return (
    <li data-reveal style={{ "--reveal-delay": `${Math.min(index, 8) * 60}ms` } as React.CSSProperties}>
      <Link
        href={clinic.href}
        className="group relative flex h-full flex-col gap-4 overflow-hidden rounded-3xl border bg-card p-5 pt-7 shadow-sm transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg focus-visible:-translate-y-1"
      >
        <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ backgroundColor: colour }} />
        <span className="flex items-center gap-3">
          {clinic.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- the clinic's own uploaded logo
            <img src={clinic.logoUrl} alt="" className="size-12 shrink-0 rounded-2xl border bg-card object-contain" />
          ) : (
            <span
              aria-hidden
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl text-lg font-medium transition-transform duration-300 group-hover:scale-105"
              style={{ backgroundColor: colour, color: bestText(colour) }}
            >
              {clinic.name.trim().charAt(0)}
            </span>
          )}
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{clinic.name}</span>
            <span dir="ltr" className="truncate text-start text-sm text-muted-foreground">
              {clinic.host}
            </span>
          </span>
        </span>
        <span className="mt-auto flex flex-wrap items-center gap-2 text-sm">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium",
              clinic.status === "active" ? "bg-soft text-soft-foreground" : "bg-destructive/10 text-destructive",
            )}
          >
            <span aria-hidden className={cn("size-1.5 rounded-full", clinic.status === "active" ? "bg-success" : "bg-destructive")} />
            {clinic.statusLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Users aria-hidden className="size-3.5" />
            {clinic.staffLabel}
          </span>
          <span className="ms-auto text-xs text-muted-foreground">{clinic.createdLabel}</span>
        </span>
      </Link>
    </li>
  );
}
