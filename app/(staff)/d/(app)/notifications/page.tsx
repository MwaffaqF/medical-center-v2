import { CalendarCheck, PhoneCall } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { DeviceSettings } from "@/components/notifications/device-settings";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { cn } from "@/lib/utils";
import { requireClinicAccess } from "@/server/auth/guards";
import { notificationFeed } from "@/server/notifications/feed";
import { sectionPath } from "@/server/routing/urls";
import { markAllSeenAction } from "./actions";

export default async function NotificationsPage() {
  const { clinic, member } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const t = await getTranslations("notifications");
  const locale = (await getLocale()) as Locale;
  const items = await notificationFeed(clinic.id, member.id);
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const received = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const visit = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const dayFmt = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const unread = items.some((i) => i.unread);

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("help")}
        actions={
          unread ? (
            <form action={markAllSeenAction}>
              <Button type="submit" variant="outline" data-testid="mark-all-read">
                {t("markAll")}
              </Button>
            </form>
          ) : undefined
        }
      />
      {items.length === 0 ? (
        <p className="rounded-2xl border bg-card px-5 py-6 text-muted-foreground" data-testid="notifications-empty">
          {t("empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-3xl border bg-card" data-testid="notifications">
          {items.map((item) => {
            const href = sectionPath("staff", item.kind === "booking" ? `/appointments/${item.id}` : "/requests");
            const when = item.kind === "booking" && item.startAt ? visit.format(item.startAt) : item.preferredDate ? dayFmt.format(new Date(`${item.preferredDate}T12:00:00Z`)) : t("anyDay");
            return (
              <li key={`${item.kind}-${item.id}`} className={cn(item.unread && "bg-wash/60")} data-testid={`notification-${item.referenceCode}`} data-unread={item.unread || undefined}>
                <Link href={href} className="flex items-start gap-3 px-5 py-4 hover:bg-wash sm:px-7">
                  <span
                    aria-hidden
                    className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", item.kind === "booking" ? "bg-band text-band-foreground" : "bg-soft text-soft-foreground")}
                  >
                    {item.kind === "booking" ? <CalendarCheck className="size-4" /> : <PhoneCall className="size-4" />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{item.patientName}</span>
                      {item.unread ? <span className="rounded-full bg-band px-2 text-xs text-band-foreground">{t("new")}</span> : null}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t(`kind.${item.kind}`)} · {t("withDoctor", { doctor: localized(locale, item.doctor.nameAr, item.doctor.nameEn) })} · {when}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{received.format(item.createdAt)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <DeviceSettings />
    </>
  );
}
