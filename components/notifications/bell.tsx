"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { unreadAction } from "@/app/(staff)/d/(app)/notifications/actions";
import { chimeEnabled, playChime } from "@/components/notifications/chime";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const POLL_MS = 20_000;
const PREFIX = /^\(\d+\+?\) /;

/** Puts "(n) " in front of the tab title while there is something new. */
function titleWithCount(title: string, count: number): string {
  const bare = title.replace(PREFIX, "");
  return count > 0 ? `(${count > 99 ? "99+" : count}) ${bare}` : bare;
}

/**
 * The top-bar bell (Plan 5, Slice 5): unread website bookings and requests for this staff member.
 * Polls every 20 seconds while the tab is visible, shows the count in the tab title, and chimes
 * when something newer than before arrives (unless this browser turned the chime off).
 */
export function NotificationBell({ href, initial }: { href: string; initial: { count: number; latest: number | null } }) {
  const t = useTranslations("notifications");
  const [count, setCount] = useState(initial.count);
  const latest = useRef(initial.latest);
  const countRef = useRef(initial.count);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await unreadAction();
        if (!alive) return;
        if (next.latest !== null && (latest.current === null || next.latest > latest.current) && next.count > 0 && chimeEnabled()) playChime();
        latest.current = next.latest;
        countRef.current = next.count;
        setCount(next.count);
      } catch {
        // Offline or signed out: try again next time.
      }
    };
    const timer = window.setInterval(poll, POLL_MS);
    const onVisible = () => void poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Keep the count in the title, also after a page change sets a new title.
  useEffect(() => {
    countRef.current = count;
    const apply = () => {
      const next = titleWithCount(document.title, countRef.current);
      if (next !== document.title) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [count]);

  const label = `${t("bell.label")}: ${t("bell.unread", { count })}`;
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      data-testid="notification-bell"
      className={cn(buttonVariants({ variant: "outline", size: "icon" }), "relative")}
    >
      <Bell className="size-4" />
      <span
        data-testid="notification-count"
        aria-hidden
        className={cn(
          "absolute -end-1.5 -top-1.5 min-w-5 rounded-full bg-destructive px-1 text-center text-[11px] leading-5 font-medium text-destructive-foreground tabular-nums",
          count === 0 && "hidden",
        )}
      >
        {count > 99 ? "99+" : count}
      </span>
    </Link>
  );
}
