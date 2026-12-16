# Medical Center v2: brief for the building agent

You are building **Medical Center v2**: a multi-clinic booking and website platform for medical clinics, in Arabic and English. It rebuilds the existing project (`MwaffaqF/Medical_center`, Cloudflare stack) on **Vercel**. It follows the stack, structure and working method of a sister project, **Matjari** (`MwaffaqF/matjari`), a multi-store online shop platform built the same way and running on Vercel.

- **New repository:** `MwaffaqF/medical-center-v2`. All new work goes here.
- **Read-only references** (do not change them):
  - `MwaffaqF/Medical_center`: the product spec, design decisions, texts, business logic and tests to port.
  - `MwaffaqF/matjari`: the architecture, patterns, Vercel setup and testing approach to copy.

Read this whole file before doing anything, then follow **"Your first task"** at the end.

---

## 1. The owner and how to work with them

- The owner is not a developer. Explain in plain language, short and concrete; no jargon without a one-line explanation.
- They test **live on Vercel after merging** each pull request. They do not run anything on their own computer.
- They have **no payment card**: prefer free plans, and say clearly when something would need one.
- **Never ask for, show or paste secrets** (database URLs, tokens, keys, passwords) in chat. Secrets go only into Vercel's environment variables, typed by the owner. Never commit secrets.
- Report each slice in two steps: **pushed** (with the pull request link) and then **live** (once the owner has merged and Vercel has deployed it).

## 2. Decisions already made by the owner

1. **Multi-clinic from day one.** Several clinics on one platform, each with its own website, staff and data, kept strictly separate (see §5).
2. **Addresses:** one Vercel address with paths until there is a custom domain; then **subdomains**: `{clinic}.domain` (clinic website), `staff.domain` (clinic dashboard), `admin.domain` (platform console). Build both modes from the start, as Matjari does.
3. **New repository** `medical-center-v2`. The old project is not migrated: its test site has demo data only, and no real patients have used it. Start with a demo seed.
4. **Hosting:** Vercel + Neon PostgreSQL + Vercel Blob.
   - Caveat: Vercel's free Hobby plan is for **non-commercial use**. Fine for building and testing; flag it again before a real clinic goes live.
5. **Product rules:** everything in the old spec (`docs/MVP-SPEC.md` in `Medical_center`) still holds, except its section 12 (architecture), which this brief replaces. Key rules:
   - cash only, no patient accounts, WhatsApp click-to-chat links,
   - booking types Visit, Re-visit and Session, priced per doctor,
   - per-date availability sessions, booking requests,
   - patients cannot cancel online,
   - roles: super admin, manager, receptionist, doctor,
   - no medical data is stored.

## 3. What to reuse from `Medical_center` (read it first)

- `docs/MVP-SPEC.md`: the product. `docs/STATUS.md`: what was built and what the owner prefers.
- **Design:**
  - a minimal, luxurious "porcelain" look with the Readex Pro font,
  - round doctor portraits (the owner prefers them over arches),
  - purposeful light motion that turns off with reduced motion,
  - branding: primary and secondary colours, logo, dark logo, cover, slogan, photo slider and website numbers.
- **Texts:** `packages/shared/src/i18n` (Arabic and English messages).
- **Business logic, ported with its tests:**
  - slot engine and availability rules (`apps/api/src/domain`),
  - re-visit rule, status transitions,
  - Arabic name matching for "same patient across bookings" (`packages/shared/src/names.ts`),
  - phone handling, validation schemas.
- **Features built beyond the spec** that must come back:
  - notification centre (bell, unread count, chime, tab count),
  - booking month calendar (week starts Saturday),
  - "Add to calendar" (.ics and Google),
  - schema.org data and link-preview images,
  - light/dark mode, super admin 2FA (TOTP), forced password change on first sign-in.
- **Not built yet in v1 (milestone M5):** cash payments, daily cash report with day closing, appointments report, CSV export.

## 4. Stack (match Matjari's versions; read its `package.json`)

- **Next.js 16 (App Router), React 19, TypeScript strict, one app.** Next.js 16 has breaking changes:
  - it uses `proxy.ts`, not `middleware.ts`,
  - read the guides in `node_modules/next/dist/docs/` before using an API,
  - run `npm run typecheck` (it runs `next typegen` first) for route types.
- **Database:** PostgreSQL (Neon in production, a local Postgres in development and tests).
  - Prisma 7 with `@prisma/adapter-pg`, client generated into `generated/prisma`.
  - `prisma.config.ts` must fall back to a placeholder `DATABASE_URL`, so `prisma generate` works in preview builds that have no database.
- **UI and text:**
  - Tailwind CSS 4 with logical properties only (RTL-safe), hand-written shadcn-style components,
  - `next-intl` (Arabic default, cookie `NEXT_LOCALE`), `next-themes`.
- **Libraries:** Zod 4, `@node-rs/argon2` (passwords), `libphonenumber-js`, `sharp`, `@vercel/blob`, `uqr` (QR codes), `web-push`.
- **Tests:** Vitest (unit, against a real test database), Playwright (browser tests).
  - Playwright and Chromium are preinstalled in cloud sessions: never run `playwright install`.

## 5. Architecture patterns to copy from Matjari

Study these Matjari files before writing the matching code here.

- **Sections and addresses**
  - Matjari: `proxy.ts`, `server/routing/*`. One app, internal path prefixes per section.
  - Subdomain mode: `admin.*` → admin console, `staff.*` → dashboard, `{clinic}.*` → that clinic's website, root → marketing page.
  - Preview mode (`PREVIEW_PATH_ROUTING=true`, a single vercel.app address): `/_admin`, `/_staff`, `/_c/{clinic}`.
  - Internal prefixes return 404 when requested directly. The proxy matcher must not skip nested paths that end in a file extension (a bug fixed in Matjari).
  - Every URL is built with one helper (`sectionPath`, `sectionUrl`, `clinicUrl`), never by hand.
- **Clinic isolation** (the most important rule)
  - Matjari: `server/db/client.ts`, migration `isolation_composite_fks`.
  - Every clinic-owned table has a required `clinicId`.
  - Clinic data is read and written only through `scopedDb(clinicId)`. It:
    - adds the clinic to every query,
    - refuses relation traversal to other clinics' data,
    - refuses nested relation writes,
    - rewrites cursors to `(clinicId, id)`.
  - Child tables reference parents with composite foreign keys `(clinicId, parentId) → (clinicId, id)`, so the database itself refuses cross-clinic links.
  - Triggers make `clinicId` immutable and guard optional links.
  - The `clinicId` always comes from the signed-in staff member's session, never from input.
  - Tests prove that clinic A cannot read or change clinic B's data.
- **Sessions and roles**
  - Matjari: `server/auth/*`.
  - Custom sessions: a random token in an HTTP-only, host-only cookie (separate cookies for admin and staff); only its SHA-256 is stored.
  - Guards `requireUser`, `requirePlatformRole`, `requireClinicAccess({ roles })`. Every page calls its guard, and a unit test checks this.
  - Super admin: TOTP two-factor, secret encrypted with a server secret.
  - Temporary passwords must be changed at first sign-in. Support can reset only clinic staff passwords, never an admin's (a security bug fixed in Matjari).
- **Abuse limits:** keep rate limits **in the database** (the v1 `rate_limits` table), not in memory. Memory is not shared between Vercel instances (a known gap in Matjari).
  - Login: 5 failures per email or 20 per IP in 15 minutes.
  - Public booking form: per IP and per phone number, plus a honeypot and Cloudflare Turnstile (free, works on Vercel).
- **Client IP:** trust exactly `TRUSTED_PROXY_HOPS=1` hop of `X-Forwarded-For`; never trust `X-Forwarded-Host`.
- **Audit log:** every write is audited (actor, clinic, action, before/after, IP hashed with `AUDIT_SALT`). Support access to a clinic is logged.
  - Matjari's admin has a read-only "view as owner" inside the admin site, plus an audit log viewer.
  - The v1 spec wants full support access for the super admin, logged. Ask the owner which they prefer.
- **Images**
  - Matjari: `lib/client-resize`, `server/images/process.ts`, `server/stores/images.ts`.
  - The browser shrinks the photo first; the server re-encodes it to WebP with sharp (EXIF stripped, size and pixel limits).
  - Storage: Vercel Blob in production, local disk in development, memory in tests.
  - A saved image URL must be one this clinic uploaded (checked against the audit log), not just any Blob URL.
  - Replaced images are deleted.
- **Money:** integers in minor units. Parse with a function that accepts Arabic digits and commas as thousands separators. The clinic's currency comes from admin-managed reference data (SYP first).
- **Time:** store UTC, show in the clinic's time zone (Asia/Damascus). Matjari has helpers to read a `datetime-local` value in a given time zone.
- **Double-booking guard:** enforce it in the database, using a Postgres exclusion constraint on a doctor's blocking appointments (check that Neon allows the `btree_gist` extension; otherwise use an equivalent atomic check), plus the slot check in the same transaction.
- **Branding colours**
  - Matjari: `server/lib/color.ts`.
  - Each clinic picks colours, and the app derives a readable palette (WCAG 4.5:1 for text, tested).
  - Dark mode uses a deep shade of the colour for large areas, softer tints for buttons and badges, and page neutrals tinted with the clinic's hue, never a bright block on black.
- **Alerts for new bookings**
  - Matjari: `server/notifications/push.ts`, `components/dashboard/orders/order-alerts.tsx`, `public/sw.js`.
  - The open dashboard checks every 20 seconds and plays a chime.
  - Web push: VAPID keys created on first use and kept server-side; endpoints limited to the real push services.
  - The dashboard can be added to the home screen (manifest, icons).
- **Vercel build**
  - Matjari: `scripts/vercel-build.mjs`, `vercel.json` region `fra1`.
  - Migrations and seed run **only** when `VERCEL_ENV=production`. Preview builds get placeholder environment values and never touch the production database.
- **Text:** all user-facing copy lives in `messages/ar/<area>.json` and `messages/en/<area>.json`. Edit those JSON files with a small script file, not with shell quoting.

## 6. Working method (the owner relies on this; keep it)

- **Plans and slices.** For each plan, write `docs/plans/<date>-plan-N-<name>.md` with slices. Each slice is one pull request.
- **Pull requests are created automatically** by you, with a clear title (e.g. "Plan 2 · Slice 1: clinics and staff").
  - Use `gh api repos/MwaffaqF/medical-center-v2/pulls`.
  - Base each branch on the latest `main`.
  - Write the PR description in plain language: what the owner can do now, safety notes, tests, and "how to try it after merging".
- **Tests are required for every slice.** Never skip or drop them.
  - Unit tests for every service rule, including clinic isolation and every refusal.
  - Browser tests (Playwright) for each user flow, run in **both** address modes: subdomains and preview paths (Matjari has a second Playwright config for path mode).
  - Lint, typecheck and production build must pass before the PR.
- **Lessons from Matjari's browser tests:**
  - Node cannot resolve `*.localhost`, so check things through the browser.
  - Wait for the page to hydrate before typing or clicking. Matjari sets `data-hydrated` on `<html>` and wraps `page.goto`; copy this.
  - Use one retry.
  - Give each test its own fresh data (fixture script against the test database).
- **Security reviews:** do focused reviews yourself where they matter (clinic isolation, sign-in and 2FA, the public booking endpoint, uploads, admin actions). Fix what you find, and mention it in the PR.
- **Cost:** work natively; do not spawn helper agents per task.
- **Commits:** end each commit message and PR description with the attribution lines your session's instructions give you.

## 7. The plans (proposed order; confirm with the owner)

1. **Foundation**
   - Repo setup, the three sections with both address modes, Postgres + Prisma, isolation layer.
   - Staff sign-in, sessions and roles, super admin 2FA, forced password change.
   - Audit log, database rate limits, Arabic/English, light/dark mode.
   - Vercel build script, a demo seed, the marketing page.
2. **Clinics and configuration**
   - Platform console: create, suspend and reactivate clinics, create a clinic's first manager, staff management, reset passwords.
   - Clinic settings and branding (colours, logos, cover, slogan, photo slider, website numbers).
   - Specialties, doctors (photos), booking types and prices.
3. **Availability and slots**
   - Availability planner, "copy previous week" with review, warnings when closing a session that has appointments.
   - The slot engine (ported with its tests), the database double-booking guard.
4. **Public website and booking**
   - Clinic website pages (home, specialties, doctors, doctor profile, contact), SEO (titles, hreflang, sitemap, schema.org, link previews), PWA.
   - Booking flow with month calendar, booking requests, "Add to calendar".
   - Turnstile, limits, confirmation page with reference code and WhatsApp button.
5. **Reception**
   - Today screen, calendar (doctors as columns), appointment panel (all status actions, reschedule, re-visit flag, WhatsApp templates).
   - New appointment with override, requests inbox, patients with matching and merge.
   - Notifications and push alerts, doctor read-only view.
6. **Cash and reports:** payments, daily cash report and day closing, appointments summary, CSV export.
7. **Pilot:** production setup, real clinic data, custom domain and subdomains, staff training, and the go-live checklist (new secrets, Turnstile on, Vercel plan question).

## 8. Vercel and Neon setup (the owner does the clicking; guide them step by step)

Do it as in Matjari's `docs/deploy-vercel.md`; read that file and adapt it.

1. In Vercel, import `medical-center-v2` from GitHub (region Frankfurt `fra1`).
2. Create a Neon PostgreSQL database in an EU (Frankfurt) region from Vercel's Storage tab, connected to **Production only**.
3. Create a Vercel Blob store, connected to **Production only**.
4. Environment variables (Production only), set by the owner: `ROOT_DOMAIN`, `PREVIEW_PATH_ROUTING=true` (until a custom domain exists), `AUDIT_SALT`, `SECRETS_KEY` (for 2FA secrets), `TRUSTED_PROXY_HOPS=1`, seed admin email, and the Turnstile keys when ready.
   - Generate secrets **on Vercel's side or with a command the owner runs**; never print a real secret in chat.
5. Pull request previews get placeholder values, as in Matjari.

## Your first task

1. Read `Medical_center` (`README.md`, `docs/MVP-SPEC.md`, `docs/STATUS.md`, the code layout) and Matjari (its design spec in `docs/superpowers/specs/`, its plans, `server/db/client.ts`, `server/routing/`, `proxy.ts`, `server/auth/`, `scripts/vercel-build.mjs`, `tests/e2e/support/`).
2. Write the **design document** for v2 in `docs/specs/<date>-medical-center-v2-design.md`:
   - the v1 product spec (link it, don't copy it all), changed to multi-clinic,
   - the new architecture (sections 4 and 5 above),
   - the address scheme, data model with `clinicId` and composite keys,
   - roles, the plans list, and what is ported from v1.
3. Ask the owner the open questions in plain language, in one message:
   - super admin support access: full rights (v1 spec) or read-only like Matjari?
   - does a clinic sign up by itself (like Matjari stores), or does the super admin create every clinic (v1 spec)?
   - the platform's name and look for the marketing page,
   - anything else the design document leaves open.
4. After the owner approves the design, write Plan 1 and start Slice 1. Open its pull request with a plain-language description and tell the owner how to set up Vercel and Neon (section 8).
