import { SpecialtyIcon } from "@/components/specialty-icon";
import type { SpecialtyIconKey } from "@/lib/specialty-icons";
import { cn } from "@/lib/utils";

/**
 * A specialty as an icon tile. `tone="band"` sits on the clinic's brand band (home page);
 * `tone="page"` sits on the page (the specialties page). The whole tile opens the specialty's page.
 */
export function SpecialtyTile({
  name,
  description,
  icon,
  href,
  index = 0,
  tone,
  testId,
}: {
  name: string;
  description: string | null;
  icon: SpecialtyIconKey;
  href: string;
  index?: number;
  tone: "band" | "page";
  testId?: string;
}) {
  return (
    <li
      data-reveal
      style={{ "--reveal-delay": `${index * 70}ms` } as React.CSSProperties}
      data-testid={testId}
      className={cn(
        "group relative flex shrink-0 flex-col gap-4 rounded-[1.5rem] border p-5 transition-[transform,background-color,box-shadow] duration-300 hover:-translate-y-1",
        tone === "band"
          ? "w-64 border-band-foreground/15 bg-band-foreground/[0.06] hover:bg-band-foreground/[0.12] focus-within:ring-2 focus-within:ring-band-foreground md:w-auto"
          : "w-auto bg-card hover:shadow-[0_24px_48px_-28px_var(--band)] focus-within:ring-2 focus-within:ring-link",
      )}
    >
      <span
        className={cn(
          "flex size-12 items-center justify-center rounded-t-full rounded-b-xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110",
          tone === "band" ? "bg-band-foreground/12" : "bg-soft text-soft-foreground",
        )}
      >
        <SpecialtyIcon icon={icon} className="size-6" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h3 className="text-lg font-medium">
          <a href={href} className="outline-none after:absolute after:inset-0 after:rounded-[1.5rem] after:content-['']">
            {name}
          </a>
        </h3>
        {description ? <p className={cn("text-sm leading-relaxed", tone === "band" ? "opacity-80" : "text-muted-foreground")}>{description}</p> : null}
      </div>
    </li>
  );
}
