# Plan 3: Availability and slots

Date: 2026-12-15
Design: [`docs/specs/2026-12-09-medical-center-v2-design.md`](../specs/2026-12-09-medical-center-v2-design.md), §14 item 3. v1 rules: `docs/MVP-SPEC.md` §8 and §11.7 in `MwaffaqF/Medical_center`.

**Goal:** the clinic says when each doctor sees patients, and the system knows exactly which times are free. Plan 4 then lets patients book those times, and Plan 5 lets reception book them.

## How availability works (from v1)

- A doctor is bookable on a date only when they have an **open session** on that date, for example *Dr. Rami, Saturday 2026-12-19, 10:00–15:00*. There is no weekly template: "copy previous week" is the shortcut.
- **Free start times** run from the session start in steps of the clinic's time step (default 10 minutes). A start time is free when:
  - the booking type's whole length fits inside the session;
  - it overlaps no booked appointment of that doctor;
  - it is at least the clinic's minimum notice from now (default 120 minutes) and within its furthest booking day (default 30).
- **Closing or changing a session** that still has booked appointments first lists those patients, so reception can contact them. Nothing is cancelled automatically.
- **Double booking** is impossible: the database itself refuses two blocking appointments of one doctor that overlap. Reception overrides (Plan 5) are marked and may overlap.
- Dates and times are the clinic's local time (`Asia/Damascus`). The week starts on Saturday.

## Rules for every slice

Plans 1 and 2's rules still apply:
- unit tests for every rule and refusal;
- browser tests in both address modes;
- lint, typecheck and build pass;
- every write is audited;
- clinic data goes through `scopedDb`;
- all texts live in the message files.

**Who uses the planner:** managers and receptionists (design §6, role table).

## Slices

### Slice 1: The planner

- v1's time helpers, with their tests:
  - local date and time conversion;
  - the week starting on Saturday;
  - calendar arithmetic.
- The `AvailabilitySession` table:
  - doctor, date, start and end, open or closed, note, who created it.
  - The database refuses overlapping sessions of one doctor on one date.
- **Dashboard → Availability:**
  - choose a doctor and a week, then see the seven days from Saturday;
  - add, edit, close, reopen and delete sessions;
  - past dates are refused;
  - start and end follow the clinic's time step.
- The demo clinic gets v1's hours for its four doctors over the next two weeks, only where a doctor has no future sessions.

### Slice 2: Free times

- v1's slot engine, with its tests. It is pure: the website, the dashboard and reception all compute the same times.
- In the planner, choose a booking type to see each day's free start times for the doctor.

### Slice 3: Copy previous week

- Copy a doctor's sessions, or every doctor's, from one week to another.
- A **review step** comes first. It lists what will be added and what is skipped, with the reason for each skipped session:
  - the date is in the past;
  - it overlaps an existing session;
  - the doctor is hidden.

### Slice 4: Double-booking guard and warnings

- The `Patient` and `Appointment` tables (design §5.2), so the guard and the warnings have something to protect. Plans 4 and 5 add the screens that create appointments.
- **The guard:** a database rule refuses overlapping blocking appointments (pending, confirmed, checked in) of one doctor, unless the appointment is a marked override. A second booking of the same time gets "This time was just taken".
- **Warnings in the planner:** closing, shortening, moving or deleting a session that has booked appointments first lists the affected patients, with their phone numbers and booking codes. The change happens only after a second confirmation, and the audit log records the affected appointments.
- Free times (Slice 2) leave out booked times.

## After Plan 3

Plan 4 builds the public website and the booking flow on top of these free times. It also brings the design refresh the owner asked for on 2026-12-15:
- colours;
- motion;
- better-arranged sections;
- an easier menu.
