import { UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

export type DoctorCardData = {
  id: string;
  slug: string;
  name: string;
  title: string | null;
  specialty: string | null;
  photoUrl: string | null;
  /** Ready-made lines: the visit price, years of experience, the next free time. */
  price: string | null;
  experience: string | null;
  next: string | null;
};

/**
 * A doctor on the website: round portrait, name, title, main specialty, price and next free time.
 * The whole card opens the doctor's profile.
 */
export function DoctorCard({ doctor, href, index = 0, fluid = false }: { doctor: DoctorCardData; href: string; index?: number; fluid?: boolean }) {
  return (
    <li
      id={`doctor-${doctor.slug}`}
      data-reveal
      style={{ "--reveal-delay": `${index * 80}ms` } as React.CSSProperties}
      className={cn(
        "group relative flex shrink-0 scroll-mt-24 flex-col items-center gap-4 rounded-[1.75rem] border bg-card p-6 text-center transition-[transform,box-shadow] duration-300 focus-within:ring-2 focus-within:ring-link hover:-translate-y-1.5 hover:shadow-[0_24px_48px_-28px_var(--band)]",
        // In a swipeable row on phones each card keeps its width; in a grid it fills its cell.
        fluid ? "w-auto" : "w-64 sm:w-auto",
      )}
      data-testid={`clinic-doctor-${doctor.slug}`}
    >
      <span className="flex size-28 items-center justify-center overflow-hidden rounded-full bg-soft text-soft-foreground ring-4 ring-wash ring-offset-2 ring-offset-card">
        {doctor.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
          <img src={doctor.photoUrl} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-110" />
        ) : (
          <UserRound aria-hidden className="size-10" />
        )}
      </span>
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-medium">
          {/* The link covers the whole card. */}
          <a href={href} className="outline-none after:absolute after:inset-0 after:rounded-[1.75rem] after:content-['']" data-testid="clinic-doctor-link">
            {doctor.name}
          </a>
        </h3>
        {doctor.title ? <p className="text-sm">{doctor.title}</p> : null}
        {doctor.specialty ? <p className="text-sm text-link">{doctor.specialty}</p> : null}
      </div>
      {doctor.price || doctor.experience || doctor.next ? (
        <div className="mt-auto flex w-full flex-col gap-1 border-t pt-4 text-sm">
          {doctor.price ? <p data-testid="clinic-doctor-price">{doctor.price}</p> : null}
          {doctor.experience ? <p className="text-muted-foreground">{doctor.experience}</p> : null}
          {doctor.next ? (
            <p className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-soft px-3 py-1.5 text-soft-foreground" data-testid="clinic-doctor-next">
              <span aria-hidden className="live-dot" />
              {doctor.next}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
