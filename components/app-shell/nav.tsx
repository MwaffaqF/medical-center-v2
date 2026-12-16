"use client";

import {
  Banknote,
  ChartColumn,
  Building2,
  CalendarClock,
  CalendarDays,
  Contact,
  PhoneCall,
  Rocket,
  LayoutDashboard,
  Layers,
  Menu,
  MessageCircle,
  Palette,
  Settings,
  Stethoscope,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const ICONS = {
  today: LayoutDashboard,
  calendar: CalendarDays,
  patients: Contact,
  requests: PhoneCall,
  availability: CalendarClock,
  doctors: Stethoscope,
  specialties: Layers,
  messages: MessageCircle,
  staff: Users,
  branding: Palette,
  settings: Settings,
  clinics: Building2,
  cash: Banknote,
  reports: ChartColumn,
  goLive: Rocket,
} satisfies Record<string, LucideIcon>;

export type StaffNavItem = { href: string; label: string; icon: keyof typeof ICONS };
export type StaffNavGroup = { label?: string; items: StaffNavItem[] };

type Labels = { nav: string; open: string; close: string };

function isActive(pathname: string, href: string, home: string): boolean {
  if (href === home) return pathname === home || pathname === `${home}/`;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavList({ groups, home, large }: { groups: StaffNavGroup[]; home: string; large?: boolean }) {
  const pathname = usePathname();
  return (
    <div className="flex flex-col gap-6">
      {groups.map((group, g) => (
        <div key={group.label ?? g} className="flex flex-col gap-1">
          {group.label ? <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p> : null}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = isActive(pathname, item.href, home);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-2xl px-2 transition-[background-color,color,transform] duration-200 active:scale-[0.98]",
                      large ? "min-h-13 text-base" : "min-h-11 text-sm",
                      active ? "bg-band font-medium text-band-foreground shadow-sm" : "text-foreground/85 hover:bg-wash hover:text-wash-foreground",
                    )}
                  >
                    {/* Each page has its icon in a small tinted tile; the current page's tile turns white on the clinic colour. */}
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-xl transition-colors",
                        active ? "bg-white/15 text-band-foreground" : "bg-soft text-soft-foreground group-hover:bg-card",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The dashboard's side menu on wide screens. */
export function StaffSidebarNav({ groups, home, label }: { groups: StaffNavGroup[]; home: string; label: string }) {
  return (
    <nav aria-label={label} data-testid="staff-nav">
      <NavList groups={groups} home={home} />
    </nav>
  );
}

/**
 * On phones and tablets the same menu slides in from the side (a modal <dialog>: focus stays
 * inside and Escape closes it). Choosing a page closes it.
 */
export function StaffMenuButton({ groups, home, labels, clinicName }: { groups: StaffNavGroup[]; home: string; labels: Labels; clinicName: string }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    drawer.current?.close();
  }, [pathname]);
  return (
    <>
      <button
        type="button"
        className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-wash lg:hidden"
        aria-label={labels.open}
        aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
        data-testid="staff-menu-open"
      >
        <Menu aria-hidden className="size-5" />
      </button>
      <dialog
        ref={drawer}
        aria-label={labels.nav}
        className="staff-drawer m-0 h-dvh max-h-none w-[min(20rem,calc(100%-3rem))] max-w-none bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40 me-auto"
        onClick={(e) => {
          // A tap on a link, or outside the panel, closes it.
          if (e.target === drawer.current || (e.target as HTMLElement).closest("a")) drawer.current?.close();
        }}
        data-testid="staff-menu"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-16 items-center justify-between gap-3 border-b px-4">
            <span className="truncate font-medium">{clinicName}</span>
            <button
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-wash"
              aria-label={labels.close}
              onClick={() => drawer.current?.close()}
              autoFocus
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <nav aria-label={labels.nav} className="flex-1 overflow-y-auto p-3">
            <NavList groups={groups} home={home} large />
          </nav>
        </div>
      </dialog>
    </>
  );
}
