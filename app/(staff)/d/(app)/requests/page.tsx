import { CalendarPlus, ExternalLink } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell/page-header";
import { RequestActions } from "@/components/reception/request-actions";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { localized } from "@/lib/localized";
import { cn } from "@/lib/utils";
import { requireClinicAccess } from "@/server/auth/guards";
import { REQUEST_FILTERS, listRequests, requestFollowupMessage, type RequestFilter } from "@/server/reception/requests";
import { sectionPath } from "@/server/routing/urls";
import { logRequestMessageAction, setRequestStatusAction } from "./actions";

export default async function RequestsPage({ searchParams }: PageProps<"/d/requests">) {
  const { clinic } = await requireClinicAccess({ roles: ["manager", "receptionist"] });
  const params = await searchParams;
  const filter: RequestFilter = REQUEST_FILTERS.find((f) => f === params.status) ?? "open";
  const t = await getTranslations("reception");
  const tb = await getTranslations("booking.types");
  const locale = (await getLocale()) as Locale;
  const { requests, counts } = await listRequests(clinic.id, filter);
  const messages = await Promise.all(requests.map((r) => (r.status === "new" || r.status === "contacted" ? requestFollowupMessage(clinic.id, r.id) : null)));
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const dayFmt = new Intl.DateTimeFormat(tag, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const received = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: clinic.timeZone });
  const countOf: Record<RequestFilter, number | null> = {
    open: counts.new + counts.contacted,
    new: counts.new,
    contacted: counts.contacted,
    converted: counts.converted,
    declined: counts.declined,
    all: null,
  };

  return (
    <>
      <PageHeader title={t("requests.title")} description={t("requests.intro")} />
      <nav aria-label={t("requests.filterLabel")} className="flex flex-wrap gap-2">
        {REQUEST_FILTERS.map((f) => (
          <Link
            key={f}
            href={sectionPath("staff", f === "open" ? "/requests" : `/requests?status=${f}`)}
            aria-current={f === filter ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm", f === filter ? "border-transparent bg-band text-band-foreground" : "hover:bg-wash")}
          >
            {t(`requests.filter.${f}`)}
            {countOf[f] ? <span className="rounded-full bg-black/10 px-2 text-xs tabular-nums">{countOf[f]}</span> : null}
          </Link>
        ))}
      </nav>

      {requests.length === 0 ? (
        <p className="rounded-2xl border bg-card px-5 py-6 text-muted-foreground" data-testid="requests-empty">
          {t("requests.empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="requests">
          {requests.map((r, i) => (
            <li key={r.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-5 sm:flex-row sm:items-start sm:justify-between" data-testid={`request-${r.referenceCode}`}>
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={sectionPath("staff", `/patients/${r.patient.id}`)} className="font-medium hover:underline">
                    {r.patient.fullName}
                  </Link>
                  <a href={`tel:${r.patient.phone}`} dir="ltr" className="text-sm tabular-nums text-muted-foreground hover:underline">
                    {r.patient.phone}
                  </a>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t(`requestStatus.${r.status}`)}</span>
                </div>
                <p className="text-sm">
                  {t("requests.wants", {
                    doctor: localized(locale, r.doctor.nameAr, r.doctor.nameEn),
                    type: tb(r.bookingType),
                    when: `${r.preferredDate ? dayFmt.format(new Date(`${r.preferredDate}T12:00:00Z`)) : t("requests.anyDay")} · ${t(`period.${r.preferredPeriod}`)}`,
                  })}
                </p>
                {r.patientNote ? <p className="text-sm whitespace-pre-line text-muted-foreground">“{r.patientNote}”</p> : null}
                <p className="text-xs text-muted-foreground">
                  {t("requests.received", { date: received.format(r.createdAt) })}
                  {r.handledByName ? ` · ${t("requests.handledBy", { name: r.handledByName })}` : ""}
                  {r.messages ? ` · ${t("requests.messages", { count: r.messages })}` : ""}
                  <span dir="ltr" className="ms-2 font-mono">
                    {r.referenceCode}
                  </span>
                </p>
              </div>
              <div className="flex flex-col items-start gap-2 sm:items-end">
                {r.status === "converted" && r.appointmentId ? (
                  <Button asChild variant="outline" size="sm">
                    <Link href={sectionPath("staff", `/appointments/${r.appointmentId}`)}>
                      <ExternalLink aria-hidden />
                      {t("requests.openAppointment")}
                    </Link>
                  </Button>
                ) : null}
                {r.status === "new" || r.status === "contacted" ? (
                  <Button asChild variant="brand" size="sm">
                    <Link href={sectionPath("staff", `/appointments/new?request=${r.id}`)} data-testid="request-book">
                      <CalendarPlus aria-hidden />
                      {t("requests.book")}
                    </Link>
                  </Button>
                ) : null}
                <RequestActions id={r.id} status={r.status} whatsappUrl={messages[i]?.url ?? null} actions={{ setStatus: setRequestStatusAction, logMessage: logRequestMessageAction }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
