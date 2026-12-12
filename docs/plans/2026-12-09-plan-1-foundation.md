# Plan 1: Foundation

Date: 2026-12-09
Design: [`docs/specs/2026-12-09-medical-center-v2-design.md`](../specs/2026-12-09-medical-center-v2-design.md) (approved by the owner on 2026-12-09)

**Goal:** a running app on Vercel with:
- the four sections (platform home page, admin console, clinic dashboard, clinic website), in both address modes;
- the database and the clinic isolation layer;
- staff sign-in with sessions and roles, super admin 2FA and forced password change;
- audit log and database rate limits;
- Arabic and English, light and dark;
- the full platform home page and the DentaLine demo clinic.

Nothing a patient books yet. That starts in Plan 4.

## Rules for every slice

- One slice = one pull request, based on the latest `main`. The title is "Plan 1 · Slice N: …".
- **Tests are required:**
  - unit tests for every rule and refusal;
  - browser tests for every flow, run in **both** address modes;
  - lint, typecheck and a production build must pass before the pull request.
- All user-facing text lives in `messages/ar.json` and `messages/en.json`, edited with `scripts/messages.mjs`.
- Layout uses logical properties only (`ms-`, `pe-`, `start-`…). Nothing is hard-coded left or right.
- Pages and server actions never import the database client. They call `server/` functions (an ESLint rule enforces this).
- No secrets in the repository or in chat.

## Slices

### Slice 1: Project skeleton and addresses

The app exists and its four sections are reachable in both address modes.

- **Project setup:** Next.js 16, React 19, TypeScript strict, Tailwind 4, ESLint, the same package versions as Matjari.
- **Settings check:** `server/env.ts` checks every setting at start-up, with clear errors.
- **Routing** (`proxy.ts`, `server/routing/*`):
  - subdomain mode: `admin.`, `staff.`, `{clinic}.` and the root domain;
  - preview mode: `/_admin`, `/_staff` and `/_c/{clinic}`;
  - the internal prefixes `/a`, `/d`, `/c` and `/m` return 404 when requested directly;
  - nested file paths are not skipped by the proxy;
  - reserved clinic addresses;
  - one URL helper builds every link (`sectionPath`, `sectionUrl`, `clinicUrl`, `clinicDisplayHost`).
- **Languages:**
  - Arabic and English through `next-intl`;
  - the clinic website carries `/ar` and `/en` in its address, and a bare clinic address redirects to the remembered or default language;
  - the other sections use the `NEXT_LOCALE` cookie;
  - a language switch and a theme switch (light, dark, automatic).
- **Look:** porcelain tokens for light and dark, the Readex Pro font, and the temporary platform name in one place.
- **Database:** Prisma 7 with the pg adapter. The first migration holds `Clinic` with the basic fields only. `prisma.config.ts` has a placeholder fallback for builds without a database.
- **Clinic website shell:** looks the clinic up by its address and shows:
  - 404 for an unknown address,
  - a neutral "temporarily unavailable" page when the clinic is suspended,
  - a simple home page with the clinic's name otherwise.
- **Placeholder pages** for the platform home page, the console and the dashboard. They get their real content in Slices 3 to 5.
- **Vercel build:** `scripts/vercel-build.mjs` runs migrations and the seed only in production, and gives preview builds placeholder values. `vercel.json` sets the region to `fra1`.
- **Seed:** creates nothing by default. With `SEED_DEMO=true` it creates the DentaLine demo clinic (name and address only for now).
- **Tests:**
  - unit tests for routing, URL building, settings, the build script, the clinic lookup and the test-database guard;
  - browser tests in both modes for sections, 404s, language and theme;
  - `<html data-hydrated>` plus a `goto` that waits for hydration.
- **Owner guide:** `docs/deploy-vercel.md` explains, step by step, how to create the Vercel project, the Neon database and the Blob store.

### Slice 2: Clinic isolation layer

Clinic data can only ever be read or written for one clinic.

- `server/db/client.ts`: `unscopedDb` and `scopedDb(clinicId)`, ported from Matjari. It covers:
  - the filter added to every query,
  - `clinicId` set on every create,
  - refusals for a foreign `clinicId`, relation traversal into platform tables, nested writes and raw SQL,
  - cursors rewritten to `(clinicId, id)`.
- **First clinic tables:**
  - `User` and `ClinicMember`;
  - `Specialty` and `Doctor`, the minimal fields needed to prove links;
  - `DoctorSpecialty`, with composite foreign keys `(clinicId, parentId) → (clinicId, id)`.
- **Database triggers:**
  - `clinicId` can never change;
  - an optional link (`Doctor.memberId`) can only point inside the same clinic.
- **Tests:**
  - clinic A cannot read, count, update, delete or link to clinic B's rows;
  - every refusal fires;
  - the database itself rejects a cross-clinic link, even through raw inserts.

### Slice 3: Staff sign-in, sessions and roles

Staff and the super admin can sign in; every page is protected.

- **Sessions:**
  - a random token in an HTTP-only, host-only cookie, one per section (`mc_session_admin`, `mc_session_staff`);
  - only the token's SHA-256 is stored;
  - sliding expiry (12 hours for staff);
  - the proxy keeps the cookie fresh.
- **Sign-in and passwords:**
  - sign-in and sign-out for the console and the dashboard;
  - passwords hashed with Argon2;
  - a password set by someone else must be changed at the next sign-in.
- **Guards:**
  - `requireUser`, `requirePlatformRole("admin")`, `requireClinicAccess({ roles })`;
  - a unit test fails if any page lacks a guard;
  - a suspended clinic's staff see a notice and cannot use the dashboard;
  - a clinic switcher for users in several clinics.
- **Rate limits in the database** (`RateLimit` table): 5 failures per email or 20 per IP in 15 minutes. The client IP trusts exactly `TRUSTED_PROXY_HOPS` hops.
- **Audit log:**
  - the `AuditLog` table and one `audit()` helper;
  - sign-ins, failures, sign-outs and password changes are logged;
  - IP addresses are hashed with `AUDIT_SALT`.
- **Seed:** the super admin from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (must change at first sign-in). With `SEED_DEMO=true`, the DentaLine manager and receptionist.
- **Tests:**
  - unit tests for sessions, guards, limits, audit and password rules;
  - browser tests in both modes: sign in, wrong password, forced change, sign out, the two sections staying separate, and a suspended clinic.

### Slice 4: Super admin two-factor (2FA)

> **Postponed by the owner (2026-12-12).** Not built in Plan 1. Recommended before the first real clinic goes live, because the super admin can open every clinic. Support mode (design §6.3) must not ship before it, since it requires a 2FA-verified console session.

The console needs an authenticator-app code.

- **Set-up at first sign-in:** a QR code (`uqr`) and a manual key, confirmed with one code.
- **The secret** is encrypted with AES-256-GCM using `SECRETS_KEY`.
- **A console session counts only after the code is verified.** Codes are rate-limited, and a used code cannot be replayed within its time window.
- Ported from v1 with its tests (`mfa-password.test.ts`).
- **Browser tests** in both modes: set-up, a wrong code, a right code, and the next sign-in asking for a code.

### Slice 5: Platform home page and demo

The public face of the platform and a demo to show.

- **The full home page** (design §16, Q3):
  - a headline with WhatsApp contact;
  - what a clinic gets, and how patients book;
  - reception and manager features;
  - trust points;
  - a link to the DentaLine demo;
  - common questions and a closing call to action.

  It comes in Arabic and English, light and dark, phone first, with light motion that respects reduced motion. It is hidden from search engines until the name is chosen.
- **`PlatformSetting` table:** the WhatsApp contact number and the platform name. The name is read from one place.
- **Demo seed:** the DentaLine clinic with its texts from v1. *Done in Plan 2 instead: the clinic fields for those texts (slogan, about, contact) arrive with the clinic profile.*
- **Browser tests** in both modes.

## After Plan 1

Plan 2 (clinics and configuration) builds on this: the console screens for clinics and staff, support mode, clinic settings and branding, specialties, doctors and prices.
