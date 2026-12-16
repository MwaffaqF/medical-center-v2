# Plan 6: Cash and reports

Design spec §1 (cash only), §5.2 (`Payment`, `CashDayClosure`), §6 (roles) and §14 item 6; v1 spec §11.11.
Workstream D in `docs/PARALLEL-WORK.md`. Builds on Plan 5's appointment statuses (`checked_in`,
`completed`, the stamps and `AppointmentEvent`).

Each slice is one pull request with unit tests, browser tests and the usual checks.

## Rules

- **Cash only.** A payment is taken at reception against an appointment that is `checked_in` or
  `completed` (`PAYABLE_STATUSES` in `lib/cash.ts`). The form starts at what is left to pay
  (`priceSnapshot` minus the payments so far); paying more than that is refused when the
  appointment has a price. Part payments are fine.
- **Cash day.** Each payment counts in the clinic's day it was taken (`cashDate`, the clinic's time
  zone), not the appointment's day.
- **Never edited, never deleted.** A wrong payment is cancelled (voided) with a reason and recorded
  again. It stays on the lists, crossed out, and is never counted. A receptionist cancels only the
  payments they took; a manager cancels any.
- **Closing a day** (managers): after counting the cash. The closing keeps the day's total and count;
  the day's payments are then locked for everyone, enforced by a database trigger. A day that has
  not started can't be closed. A manager can reopen a closed day (audited) to correct it, then
  close it again. Closing and taking a payment on the same day share a lock, so the closing total
  always matches the payments.
- **Who sees what.** Receptionists see the cash they took; managers see everyone's, by receptionist
  and by doctor, and a reminder of past days with payments that were never closed.
- Every payment, cancel, close and reopen writes the audit log.

## Slices

### Slice 1: Payments and the daily cash report (PR 21, merged)
- Tables: `Payment`, `CashDayClosure` (clinic-scoped, composite keys, clinic-id trigger, checks, the
  lock trigger).
- Appointment panel: a self-contained payment card (`components/cash/appointment-payments.tsx`,
  one line in Plan 5's panel): price, paid, left to pay, the form, the payments with cancel.
- Cash page (`/cash?date=`): day navigation, total and count, by receptionist and by doctor, the list
  of payments linking to their appointments, close or reopen the day, print (only the report
  prints), CSV download (`/cash/export?date=`). Side menu: "Cash" under Schedule.

### Slice 2: Appointments summary (managers)
- `/reports?from=&to=` (menu "Reports", managers only): quick ranges (today, last 7 days, this month,
  last month) or any range up to a year; appointments, completed, no-show rate (no-shows ÷
  (completed + no-shows)) and cash; counts by status; by doctor and by specialty (the doctor's main
  specialty) with completed, no-show, cancelled, no-show rate and cash; by booking type and by
  source. Print and CSV (`/reports/export?from=&to=`, one row per group).
- Appointments count on their own day in the clinic's time zone; cash on the day it was taken.

### Later (with the owner)
- "Mark paid" in one tap on the dashboard home's queue (Plan 5's file: agree with that thread).
- v1's printable daily list (spec §19.3).
