# Plan 5: Reception

Design spec §2 (status flow, re-visit, overrides, WhatsApp), §5.2 (tables), §10 (alerts) and §14 item 5.
Workstream C in `docs/PARALLEL-WORK.md`. Builds on Plan 4's website bookings and call-back requests
(`BookingRequest`), which are merged.

Reception's job is fast daily work on a shared front-desk computer or a phone: see who is coming,
confirm and check people in, move or cancel a time, and send the WhatsApp message that goes with it.

Each slice is one pull request with unit tests, browser tests and the usual checks (lint, type check,
unit tests, build).

## Appointment statuses (the contract Plan 6 builds on)

v1's lifecycle, unchanged (`lib/appointments.ts`):

```
pending ──► confirmed ──► checked_in ──► completed
   │            │               │
   │            └──► no_show    │
   └────────────┴───────────────┴──► cancelled
reopen: no_show or cancelled ──► confirmed (only if the time is still free)
```

| Action | From | To | Stamp written |
|---|---|---|---|
| confirm | pending | confirmed | `confirmedAt` |
| check_in | pending, confirmed | checked_in | `checkedInAt` |
| complete | confirmed, checked_in | completed | `completedAt` |
| no_show | pending, confirmed | no_show | `noShowAt` |
| cancel | pending, confirmed, checked_in | cancelled | `cancelledAt`, `cancelledById`, `cancelReason` |
| reopen | no_show, cancelled | confirmed | clears the cancel and no-show fields |

- `pending`, `confirmed` and `checked_in` hold the doctor's time (`BLOCKING_STATUSES`). Reopening
  therefore goes through the double-booking guard and can fail with "This time was just taken".
- `completed` is final. It is the status Plan 6 takes payments against (with `checked_in`, for
  clinics that take the money before the visit). The price is `Appointment.priceSnapshot`.
- Every change writes one `AppointmentEvent` row (who, when, from, to, reason), so Plan 6's reports
  can count "completed on day X" or "cancelled on day X" from the stamps or the events without
  guessing.
- All status changes go through `changeAppointmentStatus` in `server/reception/appointments.ts`,
  which checks the transition, writes the stamp, the event and the audit log in one transaction.

## Slices

### Slice 1: Calendar, appointment panel and statuses
- Tables: `AppointmentEvent` (history) and `MessageLog` (WhatsApp messages opened); `Appointment`
  gains `cancelledAt` and `noShowAt`.
- `lib/appointments.ts`: transitions (ported from v1 with its tests).
- Calendar page (`/calendar?date=`): one day, doctors as columns, their open periods shaded,
  appointments placed by time (overlapping overrides side by side), status colours that never follow
  the clinic's branding. Previous, next and today. On phones the columns scroll sideways.
- Appointment panel (`/appointments/{id}`): patient, phone (call and WhatsApp), doctor, type, time,
  price, reference, source, re-visit flag, override mark, the patient's note; the internal note;
  every allowed status action (cancel asks for a reason); WhatsApp templates filled in the patient's
  language, each opening `wa.me` and logging the message; history of status changes and messages.
- Dashboard home: today's queue (time, patient, doctor, status, the next action in one tap).
- Side menu: "Calendar" under Schedule.

### Slice 2: New appointment and reschedule
- New appointment from the calendar (tap a free time) or a button: find the patient by phone (family
  members listed), or add one; doctor, type, free times from the slot engine.
- Override: a time outside the free times after a warning; saved with `isOverride` and logged.
- Reschedule from the panel: new day, time (and doctor); writes a `rescheduled` event and offers the
  "rescheduled" WhatsApp message. Re-visit flag recomputed when the doctor or type changes.

### Slice 3: Patients
- Patient list with search by phone or name; patient page with their appointments, requests and
  notes (administrative only, never medical).
- Matching shows likely duplicates (same phone, close names). Managers merge two patients: the
  appointments and requests move to the one kept; the merge is logged.

### Slice 4: Requests inbox
- `/requests`: call-back requests from the website (B's `BookingRequest`), newest first, filtered by
  status. Mark contacted or declined, send the "request follow-up" WhatsApp message, or turn the
  request into an appointment (opens Slice 2's form pre-filled; the request becomes `converted` and
  links the appointment).

### Slice 5: Notifications and web push
- Bell in the header with the unread count (also in the tab title), and a Notifications page:
  website bookings and requests from the last 30 days. Read state per member
  (`ClinicMember.notificationsSeenAt`).
- While the dashboard is open it checks every 20 seconds and plays a soft chime (switchable per
  device).
- Web push when the dashboard is closed: `PushKey` (VAPID, created on first use) and
  `PushSubscription` tables, `public/sw.js`, endpoints limited to real push services.
- Built: pushes go to managers and receptionists only (doctors have no bell). The notification
  shows the doctor and reference code, never the patient's name (lock screens). The website's
  booking actions call `notifyStaff` inside `after()`, so a slow or failing push never delays or
  fails a booking. Gone subscriptions (404/410) are removed on send.
- Later: a dashboard home-screen manifest, so iPhones (which only allow web push for apps added to
  the Home Screen) can turn it on.
