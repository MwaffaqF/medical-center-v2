# Medical Center v2: platform design

Date: 2026-12-09
Status: **Awaiting owner approval.** All open questions answered on 2026-12-09; the platform's name, logo and colours are to come later (§16). No app code is written until this document is approved.

Sources:
- [`docs/BRIEF.md`](../BRIEF.md): the owner's brief for v2.
- v1 product spec: [`docs/MVP-SPEC.md` in `MwaffaqF/Medical_center`](https://github.com/MwaffaqF/Medical_center/blob/main/docs/MVP-SPEC.md), with v1's status in [`docs/STATUS.md`](https://github.com/MwaffaqF/Medical_center/blob/main/docs/STATUS.md).
- Sister project: [`MwaffaqF/matjari`](https://github.com/MwaffaqF/matjari), with its design in `docs/superpowers/specs/2026-12-04-matjari-platform-design.md`.

Both repositories are read-only references. Nothing in them is changed.

---

## 1. What v2 is

Medical Center v2 is the clinic booking system from v1, rebuilt to serve **many clinics on one platform** and to run on **Vercel**. Each clinic gets:

- its own bilingual website (Arabic first, English) where patients book without an account,
- its own staff dashboard for reception, managers and doctors,
- its own data, kept strictly apart from every other clinic.

The platform owner runs a console that creates and supervises clinics.

The **product** is v1's: every rule in the v1 spec still holds, except its §12 (architecture), which this document replaces. The **engineering** (stack, structure, isolation, sign-in, tests, Vercel setup) copies Matjari, which has already solved the same "many shops on one app" problem.

v1 is not migrated. Its test site holds only demo data, so v2 starts empty, with a demo seed of DentaLine Clinic.

## 2. Product rules carried over from v1 (summary)

The v1 spec is the full reference. These are its main rules, with what changes for many clinics.

| Area | Rule | Change in v2 |
|---|---|---|
| Payments | Cash only, at reception. No online payment. | None. |
| Patients | No patient accounts. A patient is a phone number plus a name. One phone can belong to several patients (a parent and children). | Patients belong to one clinic. The same person at two clinics is two separate records. |
| Booking types | Visit, Re-visit and Session. Length and price are set per doctor and per type. | None. |
| Re-visit | Re-visit means the same doctor, after a completed visit. Without one, the booking is **flagged**, not blocked. | None. |
| Availability | Doctors have per-date availability sessions, with no weekly template. "Copy previous week" includes a review step. | None. |
| Requests | A doctor with no open session in the booking window gets **booking requests** instead of bookings. | None. |
| Cancelling | Patients cannot cancel or reschedule online. Reception does it. | None. |
| Status flow | `pending → confirmed → checked_in → completed`, plus `no_show` and `cancelled`. Only `pending`, `confirmed` and `checked_in` block a slot. | None. |
| Slots | Times are offered in steps (default 10 minutes), at least 120 minutes ahead and at most 30 days ahead. Reception can override after a warning, and the override is logged. | None. |
| WhatsApp | Click-to-chat links (`wa.me`) with editable templates. The WhatsApp Business API is not available for Syria. | None. |
| Medical data | **None is stored.** Only names, phone numbers, appointment details and administrative notes. | None. |
| Roles | Super admin, manager, receptionist, doctor (read-only). | Super admin works across clinics; staff work inside a clinic (§6). |
| Syria defaults | SYP, +963, `Asia/Damascus`, the week starts on Saturday, Arabic is the default language. | These become per-clinic settings with these defaults. |

v1 features built beyond its spec all come back. Section 11 lists them with the plan that brings each back.

---

## 3. Stack

Versions follow Matjari's `package.json` at the time of setup.

| Concern | Choice |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript strict. **One app.** Next.js 16 uses `proxy.ts` in place of `middleware.ts`. Every API is checked against the guides in `node_modules/next/dist/docs/` before use. |
| Database | PostgreSQL: Neon (Frankfurt) in production, a local Postgres for development and tests. |
| ORM | Prisma 7 with `@prisma/adapter-pg`, client generated into `generated/prisma`. `prisma.config.ts` falls back to a placeholder `DATABASE_URL`, so preview builds without a database still generate the client. |
| Styling | Tailwind CSS 4 using **logical properties only** (`ms-`, `pe-`, `start-`…), so Arabic right-to-left works without separate styles. Hand-written shadcn-style components on Radix. |
| Text | `next-intl`. Arabic is the default. All copy lives in `messages/ar/<area>.json` and `messages/en/<area>.json`, which are edited with a small script, never with shell quoting. |
| Theme | `next-themes`: light, dark, or follow the device. |
| Validation | Zod 4, shared by forms and server. |
| Passwords | `@node-rs/argon2`. |
| Phones | `libphonenumber-js`. Local `09XXXXXXXX` numbers are stored as `+9639XXXXXXXX`. |
| Images | `sharp` (re-encode to WebP) and `@vercel/blob`. |
| QR codes, push | `uqr`, `web-push`. |
| Tests | Vitest against a real test database; Playwright for browser tests. |
| Hosting | Vercel in region `fra1` (Frankfurt), Neon, Vercel Blob. |

> **Plan caveat:** Vercel's free Hobby plan is for non-commercial use. It is fine for building and testing. Before a real clinic goes live this must be decided again (Plan 7).

### Project layout (mirrors Matjari)

```
medical-center-v2/
├── app/
│   ├── (marketing)/m/        platform home page
│   ├── (admin)/a/            platform console (super admin)
│   ├── (staff)/d/            clinic dashboard (manager, reception, doctor)
│   ├── (clinic)/c/[clinic]/  clinic public website
│   └── api/                  only true HTTP endpoints (uploads, push, cron later)
├── components/               shared UI (ui/, dashboard/, website/)
├── server/                   all back-end logic: db, auth, routing, audit, domain services
├── lib/                      code shared by browser and server (slot engine, names, phone, colour)
├── messages/                 ar/, en/ (one JSON file per area)
├── prisma/                   schema, migrations, seed
├── scripts/                  vercel-build.mjs, demo seed, message-edit helper
├── tests/                    unit/, e2e/ (+ e2e/preview/), setup/
└── proxy.ts                  host and path routing, session cookie refresh
```

**Layering rule (from Matjari):** pages and server actions never call Prisma directly. They call functions in `server/`, which check permissions, scope to the clinic and write the audit log.

---

## 4. Sections and addresses

There is one app with four sections. `proxy.ts` reads the host name and path and rewrites each request to an internal prefix.

| Section | Who uses it | Subdomain mode (custom domain) | Preview mode (one `*.vercel.app` address) | Internal prefix |
|---|---|---|---|---|
| Marketing page | public | `domain` (and `www.domain`) | `/` | `/m` |
| Platform console | super admin | `admin.domain` | `/_admin` | `/a` |
| Clinic dashboard | clinic staff | `staff.domain` | `/_staff` | `/d` |
| Clinic website | patients | `{clinic}.domain` | `/_c/{clinic}` | `/c/{clinic}` |

How the routing works:

- **Preview mode** is switched on with `PREVIEW_PATH_ROUTING=true`, and is used until a domain is bought. In development, the path prefixes also work on `localhost`.
- **Internal prefixes are hidden.** A request for `/a`, `/d`, `/c` or `/m` returns 404, so nobody can skip the host checks.
- **Static files.** The proxy matcher skips only top-level static files such as `/favicon.ico`. It does **not** skip nested paths that end in a file extension, such as `/_c/dentaline/sitemap.xml` or `/_staff/manifest.webmanifest`. This repeats a bug fix from Matjari.
- **Reserved clinic addresses.** These names cannot be used as a clinic address: `admin`, `staff`, `www`, `api`, `app`, `mail`, `static`, `assets`, `_next`. A clinic address is lowercase Latin letters, digits and hyphens (e.g. `dentaline`).
- **One URL helper.** Every URL is built through `server/routing/urls.ts`, with `sectionPath`, `sectionUrl`, `clinicUrl` and `clinicDisplayHost`. Nothing builds a section URL by hand. Unit tests cover both modes.
- **Host header.** The host comes from `Host` only. `X-Forwarded-Host` is never trusted.

### Language in addresses

- **Clinic website:** the language is in the path: `/ar/...` and `/en/...` under the clinic's address. Search engines need a separate address per language for `hreflang` and the sitemap. v1 did the same.
  - A bare clinic address redirects to the visitor's remembered language (cookie `NEXT_LOCALE`), or else to the clinic's default language.
- **Dashboard, console and marketing page:** the language comes from the `NEXT_LOCALE` cookie, as in Matjari. These pages are not indexed by search engines.

---

## 5. Data model

### 5.1 Isolation rules (the most important part)

**Every clinic-owned table has a required `clinicId`.** Those tables are: ClinicMember, Specialty, Doctor, DoctorSpecialty, DoctorService, AvailabilitySession, Patient, Appointment, AppointmentEvent, BookingRequest, Payment, CashDayClosure, MessageTemplate, MessageLog, GalleryImage, NotificationRead, PushSubscription and ImageUpload.

The rules, copied from Matjari's `server/db/client.ts` and its `isolation_composite_fks` migration:

1. **One way in.** Clinic data is read and written only through `scopedDb(clinicId)`. This wrapper:
   - adds `clinicId` to every query's filter. The filter is AND-ed in, so a caller's OR/NOT cannot widen it;
   - sets `clinicId` on every created row;
   - refuses a different `clinicId` in a filter or in data;
   - refuses relation traversal from clinic data into platform tables;
   - refuses nested relation writes, so child rows are created with their own scoped call;
   - rewrites pagination cursors to `(clinicId, id)`;
   - refuses raw SQL.

   The raw client, `unscopedDb`, is used only by named platform paths: sign-in, finding a clinic by its address, and the console.

2. **The database refuses cross-clinic links.** Each parent table has `@@unique([clinicId, id])`. Each child points at its parent with a **composite foreign key** `(clinicId, parentId) → parent(clinicId, id)`. For example, an appointment's `(clinicId, doctorId)` must match a doctor of the **same** clinic. Even buggy application code cannot link clinic A's appointment to clinic B's doctor.

3. **Triggers.**
   - A trigger makes `clinicId` **unchangeable** after a row is inserted.
   - Optional links (such as `Appointment.sessionId`, or `Doctor.userId` → a member) are guarded the same way. A composite key with a nullable column is not checked by Postgres when that column is NULL, so a trigger covers those links.

4. **The clinic comes from the session, never from input.**
   - In the dashboard, `clinicId` is the signed-in member's clinic. It comes from the session plus a "current clinic" cookie that is only honoured when the user really is a member of that clinic.
   - On the public website, the clinic is the one named by the host or path, looked up by address.

5. **Tests prove it.** Unit tests show that clinic A cannot read, count, update, delete or link to clinic B's rows through every service, and that each refusal fires.

### 5.2 Tables

Every table has `id` (cuid), `createdAt` and `updatedAt`. Bilingual text uses pairs (`nameAr`, `nameEn`); a missing value falls back to the other language. Money is an **integer in minor units**. Times are stored in **UTC** and shown in the clinic's time zone.

**Platform tables (no `clinicId`)**

| Table | Fields |
|---|---|
| `User` | email (unique), name, password hash, `platformRole` (`none` / `admin`), `mustChangePassword`, TOTP secret (encrypted), `totpEnabledAt`, `isActive`, `lastLoginAt`, preferred locale and theme |
| `Session` | id = SHA-256 of the token; `userId`; `section` (`admin` / `staff`); `expiresAt` (sliding); user agent; `mfaVerifiedAt`; `supportClinicId` (set while the super admin is inside a clinic in support mode) |
| `Clinic` | address slug (unique), `status` (`active` / `suspended`), names, slogan, about, contact phone, WhatsApp number, address, map link, opening hours, time zone (default `Asia/Damascus`), country code (default `SY`), currency code, default language, booking rules (`slotStepMinutes` 10, `minLeadMinutes` 120, `maxAdvanceDays` 30), branding (primary and secondary colours, logo, dark logo, cover, show-name flag), website numbers (years, patients), privacy text |
| `Currency` | ISO code, names, symbol, decimal places, enabled. Admin-managed reference data; seeded with SYP first, then USD. |
| `RateLimit` | key, count, window start. Shared by every Vercel instance. |
| `AuditLog` | actor user, clinic (optional), action, target type and id, before/after (JSON), IP hash (salted with `AUDIT_SALT`), `isSupportAction`, time |
| `PushKey` | the VAPID key pair, created on first use and kept server-side (as in Matjari) |

**Clinic tables (`clinicId` required; composite keys to parents)**

| Table | Fields |
|---|---|
| `ClinicMember` | user, `role` (`manager` / `receptionist` / `doctor`), active, `notificationsSeenAt`. Unique on (user, clinic). |
| `Specialty` | names, slug, descriptions, icon, sort order, active |
| `Doctor` | names, slug, titles, photo, bios, qualifications, spoken languages, gender, years of experience, sort order, active, optional `memberId` (doctor login) |
| `DoctorSpecialty` | doctor, specialty, primary flag |
| `DoctorService` | doctor, `bookingType` (`visit` / `revisit` / `session`), duration in minutes, price, active, notes. Unique on (doctor, type). |
| `AvailabilitySession` | doctor, date, start and end time (stored as UTC instants), `open` / `closed`, note, created by. Sessions of one doctor never overlap: enforced with an exclusion constraint. |
| `Patient` | full name, normalised name (for matching), phone (E.164), gender (optional), date of birth (optional), preferred language, administrative notes (**no medical data**), source. Indexed on (clinic, phone). |
| `Appointment` | patient, doctor, booking type, session (optional), `startAt`, `endAt`, status, source, price snapshot, `revisitFlag`, `isOverride`, patient note, internal note, cancel reason and who cancelled, confirmed / checked-in / completed times, created by, **reference code** (short, unique per clinic) |
| `AppointmentEvent` | status changes, reschedules and type changes, with who made each change and when. This is the history shown in the appointment panel. |
| `BookingRequest` | patient, doctor, booking type, preferred date and period, note, status (`new` / `contacted` / `converted` / `declined`), linked appointment, handled by |
| `Payment` | appointment, amount, method (`cash`), received by, received at, note (Plan 6) |
| `CashDayClosure` | date, closed by, closed at, total (Plan 6) |
| `MessageTemplate` | key (`confirmation` / `reminder` / `rescheduled` / `cancelled` / `request_followup`), Arabic and English bodies |
| `MessageLog` | appointment or request, template, channel `whatsapp_link`, sent by, sent at |
| `GalleryImage` | website slider photo: image, Arabic and English captions, sort order (at most 8) |
| `PushSubscription` | member, endpoint (only real push services are allowed), keys |
| `ImageUpload` | every image this clinic uploaded (Blob URL, kind, uploader). A saved image URL must appear here **for this clinic**, so a clinic cannot point at another clinic's file or at any other Blob URL. Matjari checks the audit log for this; a dedicated table is simpler and indexable. |

### 5.3 Double-booking guard

Two patients must never hold the same doctor at the same time. Three layers protect this:

1. **Slot check in the transaction.** The booking re-runs the slot engine for that doctor and time inside the same database transaction as the insert.
2. **Per-doctor lock.** The transaction first takes `pg_advisory_xact_lock` on the doctor. Two bookings for one doctor therefore run one after the other, never side by side. This alone is enough, and it works on every Postgres.
3. **Database rule.** An **exclusion constraint** forbids two overlapping *blocking* appointments for the same doctor: same `clinicId` and `doctorId`, overlapping `tstzrange(startAt, endAt)`, status in `pending` / `confirmed` / `checked_in`, and `isOverride = false`.
   - It needs the `btree_gist` extension. Neon lists it among its supported extensions; Plan 3 confirms it on the real database.
   - If it is not available, layers 1 and 2 remain and the migration skips the constraint.
   - Reception **overrides** are allowed to overlap on purpose, after a warning. They are marked `isOverride` and logged.

The second patient sees v1's message: "This time was just taken, please choose another."

---

## 6. Roles, sign-in and sessions

### 6.1 Roles

| Role | Where | Can do |
|---|---|---|
| **Super admin** (platform `admin`) | console | everything across clinics: create, suspend and reactivate clinics, create a clinic's first manager, manage staff, reset staff passwords, **support mode with full rights inside any clinic** (§6.3), audit log |
| **Manager** | one clinic | everything in the dashboard: settings, branding, specialties, doctors, prices, staff, reports, merging patients |
| **Receptionist** | one clinic | appointments, requests, patients, availability, payments, WhatsApp |
| **Doctor** | one clinic | read-only list of their own appointments. **Not in the first version** (owner's answer): doctors exist as profiles only; their sign-in comes later. |
| **Patient** | no account | browse the website, book, send requests |

v1's permissions matrix (spec §4) applies unchanged.

A user can be a member of more than one clinic, for example a doctor who works at two clinics. They then get a clinic switcher, as in Matjari. Most people will have one clinic.

### 6.2 Sign-in

Ported from Matjari's `server/auth/*`.

- **Session token.** The session is a random token in an HTTP-only, host-only cookie, with one cookie per section: `mc_session_admin` and `mc_session_staff`. The database keeps only the token's SHA-256. Sessions slide (12 hours of inactivity for staff, as in v1).
- **Guards.** Every page and server action calls a guard:
  - `requireUser(section)`;
  - `requirePlatformRole("admin")`, which returns 404 to everyone else;
  - `requireClinicAccess({ roles })`, which returns the member, the clinic and `scopedDb(clinicId)`.

  A unit test walks every page file and fails if one has no guard.
- **Super admin two-factor (TOTP).** Matjari does not have it, so it is ported from v1 (`apps/api`).
  - The admin sets it up at first sign-in.
  - The secret is encrypted with AES-256-GCM using `SECRETS_KEY`.
  - A session is not valid in the console until the code is verified.
- **Temporary passwords.** Every password set by someone else (a new account or a reset) must be changed at the next sign-in.
- **Password resets.**
  - The super admin can reset **clinic staff** passwords only, never another admin's (a password reset can never be used to take over an admin account). This repeats a security fix from Matjari.
  - A manager can reset passwords for receptionists and doctors in their own clinic.
- **Suspended clinic.**
  - Its staff cannot use the dashboard. They see a notice.
  - Its website shows a neutral "temporarily unavailable" page.

### 6.3 Support mode (owner's answer: full rights)

- From the console, the super admin can **open any clinic's dashboard with full rights**, as in the v1 spec.
- This needs a fresh 2FA-verified console session.
- While support mode is on:
  - a coloured banner shows on every page with the clinic's name and an "Exit support mode" button;
  - every action is written to the audit log with `isSupportAction = true`.
- Entering and leaving support mode are logged too.
- Support mode ends after 1 hour, or when the super admin signs out of the console.
- The console's **Activity** page lists support-mode history per clinic.
- The clinic's agreement and privacy notice must say that the platform can access data for support (v1 spec §11.13).
- There is no separate "support" helper role for now. It can be added later as a read-only role.

### 6.4 Abuse limits (in the database)

Limits are counted in the `RateLimit` table, not in memory. Memory is not shared between Vercel instances, which is a known gap in Matjari.

- **Sign-in:** 5 failures per email or 20 per IP address in 15 minutes.
- **Public booking and request form:**
  - limits per IP address and per phone number (v1's numbers);
  - a hidden honeypot field;
  - **Cloudflare Turnstile**, which is free and works on Vercel. It is required only when its keys are set, so the test site works before they exist.
- **Client IP:** the app trusts exactly `TRUSTED_PROXY_HOPS=1` hop of `X-Forwarded-For`.

### 6.5 Audit log

- **Every write is audited**, through one `audit()` helper called by the services. Each entry records the actor, clinic, action, target, before and after values, and the IP address hashed with `AUDIT_SALT`.
- Sign-ins, password changes and resets, and support access are logged too.
- The console has an audit log viewer, filterable by clinic, user, action and date.

---

## 7. Images

Ported from Matjari's `lib/client-resize`, `server/images/process.ts` and `server/stores/images.ts`.

- **In the browser:** the photo is shrunk before upload, which saves data on slow connections.
- **On the server:** `sharp` re-encodes the image to WebP. This strips EXIF data (such as camera location) and enforces size and pixel limits. Only images are accepted.
- **Storage:**
  - Vercel Blob in production,
  - local disk in development,
  - memory in tests.
- **Ownership:** a saved image URL must be one this clinic uploaded (the `ImageUpload` table).
- **Replaced images** are deleted from storage.
- **Uses:** logo, dark logo, cover, slider photos (up to 8), doctor photos and specialty icons.

## 8. Money, time and text

- **Money:**
  - amounts are integers in the currency's smallest unit, with the decimal places taken from the `Currency` table;
  - one parser accepts Arabic-Indic digits and commas as thousands separators;
  - SYP (new pound) is the default.
- **Time:**
  - stored in UTC and shown in the clinic's time zone (`Asia/Damascus`, UTC+3);
  - the week starts on Saturday;
  - Matjari's helpers convert a `datetime-local` value in a given time zone.
- **Dates:** follow the language, e.g. "السبت ٢٨ نوفمبر" / "Sat 28 Nov".
- **Digits:** Western digits by default, as in v1 and Matjari. The digit style can become a clinic setting later.

## 9. Branding and look

### Clinic website

The clinic website keeps v1's **"porcelain"** look:

- **Type and space:** minimal and luxurious, with generous space, thin lines, and Readex Pro for Arabic and Latin.
- **Doctor portraits are round.** The owner prefers them to arches.
- **The hero photo slider keeps v1's arch frame** (owner's answer).
- **Motion:** purposeful and light. It includes:
  - the hero photo slider and counting numbers;
  - swipeable doctors and gentle reveals while scrolling;
  - a header that slims down and a booking bar on phones;
  - an animated booking confirmation.

  All motion is off when the device asks for reduced motion.

### Branding per clinic

Each clinic sets:

- primary and secondary colours,
- logo, dark logo and cover image,
- slogan,
- photo slider,
- website numbers (years of experience, patients treated).

The branding is applied on the server, so the default colours never flash before the clinic's colours appear.

### Colour engine

v1's `brand.ts` and Matjari's `server/lib/color.ts` are merged into one engine:

- **Readable shades.** A full shade scale is derived from each colour, and the button shade always keeps white text readable (WCAG 4.5:1). Unit tests check the contrast.
- **Dark mode:**
  - a deep shade of the colour fills large areas;
  - softer tints are used for buttons and badges;
  - page neutrals are tinted with the clinic's hue.

  There is never a bright block of colour on black.
- **Status colours** (pending, cancelled, …) never change with the branding.

### Dashboard and console

These use the platform's own look, tinted with the clinic's colours in the dashboard, in light and dark.

## 10. Alerts for new bookings

Ported from Matjari's `server/notifications/push.ts`, `order-alerts.tsx` and `public/sw.js`, plus v1's notification centre.

- **Bell and Notifications page.** Website bookings and requests from the last 30 days appear here. The unread count is kept per person (`ClinicMember.notificationsSeenAt`) and shows in the browser tab title.
- **While the dashboard is open:** it checks every 20 seconds and plays a soft chime, which can be switched off per device.
- **Web push** (when the dashboard is closed):
  - VAPID keys are created on first use and kept on the server;
  - subscription endpoints are limited to the real push services.
- **Home screen:** the dashboard can be added to a phone's home screen (manifest, icons, service worker).

---

## 11. What is ported from v1, and where it goes

| v1 source | v2 destination | Plan |
|---|---|---|
| `packages/shared/src/i18n/{ar,en}.json` | `messages/{ar,en}.json` (restructured by section) | 1, then each plan adds its texts |
| `packages/shared/src/slots.ts`, `time.ts`, `apps/api/src/domain/availability.ts` + tests | `lib/slots/`, `server/availability/` | 3 |
| `packages/shared/src/appointments.ts` (status transitions, re-visit rule) + tests | `lib/appointments.ts`, `server/appointments/` | 3 and 5 |
| `packages/shared/src/names.ts` (Arabic name matching) + tests | `lib/names.ts` | 4 (website bookings use it) |
| `packages/shared/src/phone.ts` + tests | `lib/phone.ts`, merged with Matjari's `server/lib/phone.ts` | 1 |
| `packages/shared/src/schemas.ts` | Zod schemas next to each service | each plan |
| `packages/shared/src/brand.ts` + tests, `theme-dark.css` | `lib/color.ts` (merged with Matjari's), theme tokens in `app/globals.css` | 1 (tokens), 2 (clinic branding) |
| `apps/api/src/domain/booking.ts`, `patients.ts` | `server/booking/`, `server/patients/` | 4 and 5 |
| `apps/api/src/domain/default-templates.ts`, `messages.ts` | `server/messages/` | 5 |
| TOTP and password rules (`apps/api`), `mfa-password.test.ts` | `server/auth/totp.ts` | 1 |
| Website (`apps/web`): porcelain design, hero slider, round doctor cards, month calendar, "Add to calendar" (.ics and Google), schema.org, link previews | `app/(clinic)/…`, `components/website/` | 4 |
| Dashboard (`apps/dashboard`): Today, calendar, appointment panel, new appointment, requests, patients with merge, notifications, branding page | `app/(staff)/…`, `components/dashboard/` | 2 and 5 |
| `scripts/demo-dental.ts` (DentaLine demo) | `prisma/seed-demo.ts` | 1 (clinic and manager), then each plan adds its part |
| v1 tests (131) | ported alongside each piece above | each plan |

## 12. Testing

Every slice ships with tests. None are skipped or dropped.

- **Unit tests (Vitest, real Postgres test database):**
  - every service rule and every refusal;
  - clinic isolation for every clinic table and service;
  - the guards, including a test that every page calls one;
  - routing in both address modes;
  - the colour contrast rules;
  - the ported v1 tests.
- **Browser tests (Playwright):** each user flow runs **twice**, once in subdomain mode (`*.localhost`) and once in preview-path mode (a second config, as in Matjari). Lessons copied from Matjari:
  - Node cannot resolve `*.localhost`, so checks go through the browser;
  - `<html data-hydrated>` is set once React has hydrated, and the wrapped `page.goto` waits for it before any typing or clicking;
  - one retry;
  - each test gets its own fresh data from a fixture script against the test database.
- **Before every pull request:** lint, typecheck (`next typegen && tsc`), unit tests, browser tests and a production build must all pass.
- **Focused security reviews** where they matter most:
  - clinic isolation,
  - sign-in and 2FA,
  - the public booking endpoint,
  - uploads,
  - admin actions.

  Findings are fixed and listed in the pull request.

## 13. Vercel build and environments

Ported from Matjari's `scripts/vercel-build.mjs` and `docs/deploy-vercel.md`.

- **Production builds** (`VERCEL_ENV=production`) run `prisma migrate deploy`, then the seed (the super admin and reference data; the demo clinic only when `SEED_DEMO=true`), then `next build`.
- **Preview builds** never touch the database. They get placeholder values and only build.
- **Environment variables**, set by the owner on Vercel for Production only:
  - `DATABASE_URL`, `DIRECT_URL` (Neon),
  - `BLOB_READ_WRITE_TOKEN` (added by Vercel when the Blob store is connected),
  - `ROOT_DOMAIN`, `PREVIEW_PATH_ROUTING=true` (until a domain exists),
  - `AUDIT_SALT`, `SECRETS_KEY`, `TRUSTED_PROXY_HOPS=1`,
  - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (a temporary password that must be changed at first sign-in),
  - later `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
- **Secrets** are generated with a password manager or on Vercel. They are never printed in chat and never committed.

## 14. Plans

Each plan is written as `docs/plans/<date>-plan-N-<name>.md` and split into slices. Each slice is one pull request.

1. **Foundation.** Repository setup; the four sections in both address modes; Postgres and Prisma; the isolation layer with its tests; staff sign-in, sessions and guards; super admin 2FA; forced password change; audit log; database rate limits; Arabic and English; light and dark; the Vercel build script; demo seed; the full marketing page (§16, Q3).
2. **Clinics and configuration.**
   - Console: create, suspend and reactivate clinics; a clinic's first manager; staff; password resets; support mode (full rights, banner, every action logged).
   - Clinic settings and branding.
   - Specialties, doctors (photos), booking types and prices.
   - WhatsApp templates.
3. **Availability and slots.** Planner (week view starting Saturday); copy previous week with review; warnings when a change affects booked patients; the slot engine (ported with its tests); the double-booking guard.
4. **Public website and booking.**
   - Pages: home, specialties, doctors, doctor profile, contact and privacy.
   - SEO: titles, `hreflang`, sitemap, schema.org, link previews. Home-screen install (PWA).
   - Booking flow with the month calendar; booking requests; "Add to calendar".
   - Turnstile, limits, and the confirmation page with reference code and WhatsApp button.
5. **Reception.**
   - Today screen and calendar (doctors as columns).
   - Appointment panel: every status action, reschedule, re-visit flag, WhatsApp templates and history.
   - New appointment with override; requests inbox; patients with matching and merge.
   - Notifications and web push.
6. **Cash and reports.** Payments; daily cash report with day closing; appointments summary; CSV export. These are v1's unfinished M5.
7. **Pilot.** Production setup; real clinic data; custom domain and subdomains; staff training; go-live checklist (new secrets, Turnstile on, the Vercel plan question, the legal check from v1 §17).

**Later (after the pilot):** doctor sign-in with a read-only view of their own appointments.

v1's "offline mode and printable daily list" (spec §19.3) fits into Plan 5 or 6. Its place will be decided with the owner then.

## 15. Decisions made by Claude (for the owner to check)

These were not in the brief. They are sensible defaults and can be changed.

1. **Website language in the address.**
   - The clinic website keeps `/ar/` and `/en/` in the address, for search engines, as in v1.
   - The dashboard and console remember the language in a cookie, as in Matjari.
2. **A user can belong to several clinics**, with a switcher (Matjari's model). Example: a doctor working at two clinics.
3. **Patients are per clinic.** Matching by phone and name happens only inside one clinic.
4. **Per-doctor lock plus database rule** for double booking (§5.3). Overrides are marked and allowed to overlap.
5. **Uploaded images are tracked in their own table** (`ImageUpload`), rather than through the audit log, to check that each image belongs to the clinic.
6. **Staff sessions last 12 hours of inactivity**, as in v1. Matjari uses 30 days. Reception computers are shared, so the shorter time is safer.
7. **Reserved clinic addresses:** `admin`, `staff`, `www`, `api`, `app`, `mail`, `static`, `assets`.
8. **Turnstile is required only when its keys are set.** Plan 7 turns it on for production.
9. **The demo clinic is seeded only when `SEED_DEMO=true`**, so a real production database never gets demo data by accident.

## 16. Owner's answers

Answered on 2026-12-09:

- **Q1. Super admin support access: full rights inside a clinic,** as in the v1 spec, with a banner and every action logged (§6.3). No separate support role for now.
- **Q2. How clinics join: the super admin creates every clinic** and its first manager. There is no self sign-up for clinics.
- **Q4. Hero slider: keep the arch frame,** with round doctor portraits.
- **Q5. Doctor sign-in: later,** not in the first version.

- **Q3. The platform itself:**
  - **Name, logo and colours: not decided yet.** Until they are, the platform uses:
    - a temporary name, "Clinic Platform" / "منصة العيادات";
    - a plain text logo;
    - the neutral porcelain palette with one calm accent colour.

    The name lives in one config value plus the message files, and the colours in one set of theme tokens. Changing them later is a small change in one place.
  - **Marketing page: a full page listing the features.** It is built in Plan 1, in Arabic and English, light and dark, on phones first. Its sections:
    1. A headline, a short pitch and a WhatsApp contact button.
    2. "What a clinic gets": its own website, online booking, the reception dashboard, notifications, branding, Arabic and English.
    3. How booking works for patients, in three steps.
    4. Features for reception and managers: Today screen, calendar, requests, patients, WhatsApp messages, and cash reports when Plan 6 lands.
    5. Trust points: each clinic's data is kept separate, no medical records are stored, and it works on phones and slow connections.
    6. A link to see the demo clinic (DentaLine).
    7. Frequently asked questions.
    8. A closing contact call to action.

    The WhatsApp contact number is a platform setting the super admin can edit. The page stays out of search engines until the name is chosen.
