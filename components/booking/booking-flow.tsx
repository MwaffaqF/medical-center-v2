"use client";

import { ArrowLeft, CalendarDays, Check, Clock, PhoneCall, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { BookingErrorCode } from "@/server/booking/errors";
import type { MonthFreeTimes } from "@/server/booking/free-times";
import { cn } from "@/lib/utils";
import { CallBackForm } from "./callback-form";
import { DetailsForm, type Details } from "./details-form";
import { MonthCalendar } from "./month-calendar";
import { Turnstile } from "./turnstile";

export type FlowType = "visit" | "revisit" | "session";

export type FlowDoctor = {
  id: string;
  name: string;
  title: string | null;
  specialty: string | null;
  photoUrl: string | null;
  services: { bookingType: FlowType; durationMinutes: number; price: string | null }[];
};

type Actions = {
  loadMonth: (doctorId: string, bookingType: string, month: string | null) => Promise<MonthFreeTimes | null>;
  book: (fd: FormData) => Promise<{ error?: BookingErrorCode; field?: string } | undefined>;
  request: (fd: FormData) => Promise<{ error?: BookingErrorCode; field?: string; referenceCode?: string } | undefined>;
};

type Step = "doctor" | "type" | "day" | "time" | "details" | "confirm" | "request";
const STEPS: Step[] = ["doctor", "type", "day", "time", "details", "confirm"];


const PERIOD_OF = (time: string) => (time < "12:00" ? "morning" : time < "17:00" ? "afternoon" : "evening");

/**
 * The website booking steps: doctor, booking type (price and length), a month calendar with the days
 * that have free times, a time, the visitor's details, then a check before confirming. A doctor with
 * no free time in the booking window offers "Request a call back" instead.
 */
export function BookingFlow({
  doctors,
  initialDoctorId,
  locale,
  privacyHref,
  siteKey,
  actions,
}: {
  doctors: FlowDoctor[];
  initialDoctorId: string | null;
  locale: "ar" | "en";
  privacyHref: string;
  siteKey: string | null;
  actions: Actions;
}) {
  const t = useTranslations("booking");
  const localeTag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const initial = doctors.find((d) => d.id === initialDoctorId) ?? (doctors.length === 1 ? doctors[0] : undefined);
  const [step, setStep] = useState<Step>(initial ? (initial.services.length === 1 ? "day" : "type") : "doctor");
  const [doctorId, setDoctorId] = useState<string | null>(initial?.id ?? null);
  const [bookingType, setBookingType] = useState<FlowType | null>(initial?.services.length === 1 ? initial.services[0]!.bookingType : null);
  const [month, setMonth] = useState<MonthFreeTimes | null>(null);
  const [loadingMonth, startLoading] = useTransition();
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ time: string; startAt: number } | null>(null);
  const [details, setDetails] = useState<Details>({ fullName: "", phone: "", note: "", consent: false, website: "" });
  const [error, setError] = useState<{ code: BookingErrorCode; field?: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);

  const doctor = doctors.find((d) => d.id === doctorId) ?? null;
  const service = doctor?.services.find((s) => s.bookingType === bookingType) ?? null;

  const load = useCallback(
    (wanted: string | null, keepDate = false) => {
      if (!doctorId || !bookingType) return;
      startLoading(async () => {
        const result = await actions.loadMonth(doctorId, bookingType, wanted);
        startLoading(() => {
          setMonth(result);
          if (!keepDate) setDate(null);
          if (result && !result.hasAny) setStep((s) => (s === "day" ? "request" : s));
        });
      });
    },
    [actions, doctorId, bookingType],
  );

  // Load the calendar when the doctor and type are known.
  useEffect(() => {
    if (step === "day" && !month && doctorId && bookingType) load(null);
  }, [step, month, doctorId, bookingType, load]);

  // Move focus to the step's heading so screen readers and keyboards follow along.
  const go = (next: Step) => {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };

  const pickDoctor = (id: string) => {
    const d = doctors.find((x) => x.id === id)!;
    setDoctorId(id);
    setMonth(null);
    setDate(null);
    setSlot(null);
    setError(null);
    if (d.services.length === 1) {
      setBookingType(d.services[0]!.bookingType);
      go("day");
    } else {
      setBookingType(null);
      go("type");
    }
  };

  const pickType = (type: FlowType) => {
    setBookingType(type);
    setMonth(null);
    setDate(null);
    setSlot(null);
    setError(null);
    go("day");
  };

  const back = () => {
    setError(null);
    const order: Step[] = STEPS.filter((s) => !(s === "type" && doctor && doctor.services.length === 1) && !(s === "doctor" && doctors.length === 1));
    if (step === "request") return go(month?.hasAny ? "time" : "day");
    const i = order.indexOf(step);
    if (i > 0) go(order[i - 1]!);
  };

  const submit = () => {
    if (!doctor || !bookingType || !slot) return;
    const fd = new FormData();
    fd.set("doctorId", doctor.id);
    fd.set("bookingType", bookingType);
    fd.set("startAt", String(slot.startAt));
    fd.set("fullName", details.fullName);
    fd.set("phone", details.phone);
    fd.set("note", details.note);
    fd.set("consent", details.consent ? "on" : "");
    fd.set("website", details.website);
    fd.set("locale", locale);
    if (token) fd.set("cf-turnstile-response", token);
    setError(null);
    startSending(async () => {
      const result = await actions.book(fd);
      if (!result?.error) return; // the action opened the confirmation page
      const code = result.error;
      startSending(() => {
        setError({ code, field: result.field });
        if (code === "slot_taken") {
          setSlot(null);
          load(month?.month ?? null, true);
          go("time");
        } else if (result.field) go("details");
        else if (code === "doctor_unavailable") go("doctor");
        else if (code === "type_unavailable") go("type");
      });
    });
  };

  const dayLabel = (d: string) => new Intl.DateTimeFormat(localeTag, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const whenLabel = (d: string, time: string) => `${dayLabel(d)}${locale === "ar" ? "، " : ", "}${time}`;
  const typeName = (type: FlowType) => t(`types.${type}`);

  const freeCounts = Object.fromEntries(Object.entries(month?.days ?? {}).map(([d, times]) => [d, times.length]));
  const times = date && month ? (month.days[date] ?? []) : [];
  const shownSteps = STEPS.filter((s) => !(s === "doctor" && doctors.length === 1));
  const stepIndex = step === "request" ? -1 : shownSteps.indexOf(step);

  if (doctors.length === 0) {
    return (
      <Card>
        <p className="text-muted-foreground" data-testid="booking-closed">
          {t("noDoctors")}
        </p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4" data-testid="booking-flow" data-step={step}>
      {stepIndex >= 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{t("stepOf", { step: stepIndex + 1, total: shownSteps.length })}</p>
          <ol aria-hidden className="flex gap-1.5">
            {shownSteps.map((s, i) => (
              <li key={s} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", i <= stepIndex ? "bg-band" : "bg-muted")} />
            ))}
          </ol>
        </div>
      ) : null}

      {/* What has been chosen so far, each with a quick way back to change it. */}
      {doctor && step !== "doctor" ? (
        <div className="flex flex-wrap gap-2 text-sm" data-testid="booking-chosen">
          <Chip icon={<UserRound aria-hidden className="size-4" />} onClick={doctors.length > 1 ? () => go("doctor") : undefined} label={t("change")}>
            {doctor.name}
          </Chip>
          {service && step !== "type" ? (
            <Chip onClick={doctor.services.length > 1 ? () => go("type") : undefined} label={t("change")}>
              {typeName(service.bookingType)}
            </Chip>
          ) : null}
          {date && slot && ["details", "confirm"].includes(step) ? (
            <Chip icon={<CalendarDays aria-hidden className="size-4" />} onClick={() => go("day")} label={t("change")}>
              <span dir="auto">{whenLabel(date, slot.time)}</span>
            </Chip>
          ) : null}
        </div>
      ) : null}

      <Card arch>
        {step !== "doctor" && !(step === "type" && doctors.length === 1) && !(step === "day" && doctors.length === 1 && doctor?.services.length === 1) ? (
          <button type="button" onClick={back} className="-ms-2 inline-flex min-h-11 items-center gap-1 self-start rounded-full px-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
            {t("back")}
          </button>
        ) : null}

        {error && step !== "details" ? (
          <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive" data-testid="booking-error">
            {t(`errors.${error.code}`)}
          </p>
        ) : null}

        {step === "doctor" ? (
          <Section title={t("chooseDoctor")} heading={heading}>
            <ul className="grid gap-3 sm:grid-cols-2">
              {doctors.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => pickDoctor(d.id)}
                    data-testid={`pick-doctor-${d.id}`}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-3xl border bg-card p-3 text-start transition-[background-color,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-band hover:bg-soft",
                      d.id === doctorId && "border-band bg-soft",
                    )}
                  >
                    <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-wash text-wash-foreground">
                      {d.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
                        <img src={d.photoUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <UserRound aria-hidden className="size-6" />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{d.name}</span>
                      {d.specialty || d.title ? <span className="truncate text-sm text-muted-foreground">{d.specialty ?? d.title}</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {step === "type" && doctor ? (
          <Section title={t("chooseType")} heading={heading}>
            <ul className="flex flex-col gap-3">
              {doctor.services.map((s) => (
                <li key={s.bookingType}>
                  <button
                    type="button"
                    onClick={() => pickType(s.bookingType)}
                    data-testid={`pick-type-${s.bookingType}`}
                    className={cn(
                      "flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-3xl border bg-card px-4 py-3 text-start transition-[background-color,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-band hover:bg-soft",
                      s.bookingType === bookingType && "border-band bg-soft",
                    )}
                  >
                    <span className="flex flex-col">
                      <span className="font-medium">{typeName(s.bookingType)}</span>
                      <span className="text-sm text-muted-foreground">{t(`typeHelp.${s.bookingType}`)}</span>
                    </span>
                    <span className="flex items-center gap-3 text-sm">
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Clock aria-hidden className="size-4" />
                        {t("minutes", { count: s.durationMinutes })}
                      </span>
                      <span className="font-medium">{s.price ?? t("askPrice")}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {step === "day" ? (
          <Section title={t("chooseDay")} heading={heading}>
            {month ? (
              <MonthCalendar
                month={month.month}
                firstMonth={month.firstMonth}
                lastMonth={month.lastMonth}
                freeCounts={freeCounts}
                selected={date}
                localeTag={localeTag}
                loading={loadingMonth}
                onMonth={(m) => load(m)}
                onPick={(d) => {
                  setDate(d);
                  setSlot(null);
                  setError(null);
                  go("time");
                }}
              />
            ) : (
              <p className="text-muted-foreground" aria-live="polite">
                {t("loading")}
              </p>
            )}
            {month?.hasAny ? <RequestLink onClick={() => go("request")} label={t("request.link")} /> : null}
          </Section>
        ) : null}

        {step === "time" && date ? (
          <Section title={t("chooseTime")} heading={heading} subtitle={dayLabel(date)}>
            {times.length === 0 ? (
              <p className="text-muted-foreground">{loadingMonth ? t("loading") : t("monthEmpty")}</p>
            ) : (
              <div className="flex flex-col gap-4" data-testid="booking-times">
                {(["morning", "afternoon", "evening"] as const).map((period) => {
                  const list = times.filter((x) => PERIOD_OF(x.time) === period);
                  if (list.length === 0) return null;
                  return (
                    <div key={period} className="flex flex-col gap-2">
                      <p className="text-sm text-muted-foreground">{t(period)}</p>
                      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {list.map((x) => (
                          <li key={x.startAt}>
                            <button
                              type="button"
                              dir="ltr"
                              onClick={() => {
                                setSlot(x);
                                setError(null);
                                go("details");
                              }}
                              aria-pressed={slot?.startAt === x.startAt}
                              data-testid={`time-${x.time}`}
                              className={cn(
                                "h-11 w-full rounded-full border bg-card font-medium tabular-nums transition-[background-color,transform,border-color] duration-150 hover:-translate-y-0.5 hover:border-band hover:bg-soft",
                                slot?.startAt === x.startAt && "border-primary bg-primary text-primary-foreground",
                              )}
                            >
                              {x.time}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
            <RequestLink onClick={() => go("request")} label={t("request.link")} />
          </Section>
        ) : null}

        {step === "details" ? (
          <Section title={t("steps.details")} heading={heading}>
            <DetailsForm
              details={details}
              onChange={setDetails}
              error={error}
              privacyHref={privacyHref}
              onSubmit={() => {
                setError(null);
                go("confirm");
              }}
              submitLabel={t("next")}
            />
          </Section>
        ) : null}

        {step === "confirm" && doctor && service && date && slot ? (
          <Section title={t("review")} heading={heading}>
            <dl className="grid gap-x-6 gap-y-3 rounded-3xl bg-soft p-4 text-soft-foreground sm:grid-cols-2" data-testid="booking-review">
              <Row label={t("summary.doctor")}>{doctor.name}</Row>
              <Row label={t("summary.type")}>
                {typeName(service.bookingType)} · {t("minutes", { count: service.durationMinutes })}
              </Row>
              <Row label={t("summary.when")}>{whenLabel(date, slot.time)}</Row>
              <Row label={t("summary.price")}>{service.price ?? t("askPrice")}</Row>
              <Row label={t("summary.name")}>{details.fullName}</Row>
              <Row label={t("summary.phone")}>
                <span dir="ltr">{details.phone}</span>
              </Row>
              {details.note ? <Row label={t("summary.note")}>{details.note}</Row> : null}
            </dl>
            <p className="text-sm text-muted-foreground">{t("payNote")}</p>
            {siteKey ? <Turnstile siteKey={siteKey} locale={locale} onToken={setToken} /> : null}
            <Button type="button" variant="brand" size="lg" onClick={submit} disabled={sending || (Boolean(siteKey) && !token)} className="w-full rounded-full sm:w-auto" data-testid="booking-confirm">
              <Check aria-hidden className="size-5" />
              {sending ? t("sending") : t("confirm")}
            </Button>
          </Section>
        ) : null}

        {step === "request" && doctor ? (
          <Section title={t("request.title")} heading={heading}>
            {!month?.hasAny ? (
              <p className="rounded-2xl bg-soft px-4 py-3 text-soft-foreground" data-testid="booking-no-times">
                {t("request.none", { doctor: doctor.name })} {t("request.offer")}
              </p>
            ) : (
              <p className="text-muted-foreground">{t("request.offer")}</p>
            )}
            <CallBackForm
              doctorId={doctor.id}
              bookingType={bookingType ?? doctor.services[0]!.bookingType}
              locale={locale}
              privacyHref={privacyHref}
              siteKey={siteKey}
              details={details}
              onDetails={setDetails}
              send={actions.request}
            />
          </Section>
        ) : null}
      </Card>
    </div>
  );
}

function Card({ children, arch = false }: { children: ReactNode; arch?: boolean }) {
  return (
    <div className="relative flex flex-col gap-5 overflow-clip rounded-[2rem] border bg-card p-5 shadow-[0_18px_40px_-28px_var(--band)] sm:p-7">
      {/* A soft wash of the clinic's colour at the top of the booking card. */}
      {arch ? <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-wash to-transparent" /> : null}
      <div className="relative flex flex-col gap-5">{children}</div>
    </div>
  );
}

function Section({ title, subtitle, heading, children }: { title: string; subtitle?: string; heading: React.RefObject<HTMLHeadingElement | null>; children: ReactNode }) {
  return (
    <section className="page-enter flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-light text-wash-foreground outline-none">
          {title}
        </h2>
        {subtitle ? <p className="text-muted-foreground">{subtitle}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Chip({ children, icon, onClick, label }: { children: ReactNode; icon?: ReactNode; onClick?: () => void; label: string }) {
  const body = (
    <>
      {icon}
      <span className="truncate">{children}</span>
    </>
  );
  if (!onClick) return <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-soft px-3 py-1.5 text-soft-foreground">{body}</span>;
  return (
    <button type="button" onClick={onClick} title={label} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-soft px-3 py-1.5 text-soft-foreground hover:bg-wash">
      {body}
    </button>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs opacity-75">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function RequestLink({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium text-link underline-offset-4 hover:underline" data-testid="request-link">
      <PhoneCall aria-hidden className="size-4" />
      {label}
    </button>
  );
}
