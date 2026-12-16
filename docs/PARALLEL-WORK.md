# Working in parallel

Several Claude threads work on this repository at the same time, each on its own branch and pull
request. The owner merges each pull request when it is ready, in any order, and tests it live on
Vercel. These rules keep the threads from changing the same files.

## Who owns what

Each workstream owns its folders. Only that workstream changes them. If you need a change in
another workstream's folder, keep it to the smallest possible edit and say so in the pull request.

| Workstream | Owns |
| --- | --- |
| **A. Website pages and search** (Plan 4, Slices 5–6) | `app/(clinic)/**` except the booking pages below; `components/site/**`; `server/clinics/public.ts`, `server/clinics/public-times.ts`; new `server/seo/**`; sitemap, robots and manifest routes; `messages/*/site.json`, `messages/*/clinic.json` |
| **B. Online booking** (Plan 4, Slices 7–8) | `app/(clinic)/c/[clinic]/[locale]/book/**` (booking steps, confirmation, call-back request); new `components/booking/**`; new `server/booking/**`; `messages/*/booking.json`; the `BookingRequest` table |
| **C. Reception** (Plan 5) | New dashboard pages under `app/(staff)/d/(app)/` (calendar, appointments, patients, requests, notifications); `app/(staff)/d/(app)/page.tsx` and `server/clinics/today.ts`; `components/app-shell/**` (side menu); new `components/reception/**`, `server/reception/**`, `server/notifications/**`; `public/sw.js`; `messages/*/reception.json`, `messages/*/notifications.json`; notification and push tables |
| **D. Cash and reports** (Plan 6, starts after C's appointment statuses are merged) | New `server/cash/**`, `components/cash/**`, its dashboard pages; `messages/*/cash.json`; payment tables |

Folders not listed (Plans 1–3: settings, branding, doctors, specialties, availability, admin console,
sign-in) are finished work. Change them only to fix a bug the workstream needs fixed.

### Agreed links between workstreams

- **Booking page address:** `/{locale}/book`, and `/{locale}/book?doctor={doctorId}` to start with
  one doctor chosen. Build it with `clinicPath(slug, …)` from `server/routing/url-builder.ts`.
  A links its "Book" buttons there. B switches the site's main Book button (`bookHref` in
  `app/(clinic)/c/[clinic]/[locale]/layout.tsx`, now `#contact`) to the booking page in the same
  pull request that ships the booking page.
- **New bookings on the dashboard home:** B builds a self-contained `components/booking/new-bookings.tsx`
  (newest website bookings and call-back requests) and adds it to `app/(staff)/d/(app)/page.tsx`
  with one line. C keeps that line when it reworks the page.
- **Requests inbox (C)** needs B's `BookingRequest` table. C builds it after B's table is merged.
- **Side menu:** C owns `components/app-shell/nav.tsx`. B and D add their menu entries with one line
  each, if they need one.

## Shared files (anyone may change, with care)

`prisma/schema.prisma` and `prisma/migrations/`, `messages/*/common.json`, `messages/*/errors.json`,
`lib/**`, `package.json`, `proxy.ts`, `tests/setup/factories.ts`.

- Add, don't rewrite: put new texts and new models at the end of their group or file.
- **Database changes:**
  - Put new models at the end of `schema.prisma`, under a comment that names the workstream.
  - At most one migration per pull request.
  - Before the owner merges a pull request with a migration, merge `main` into the branch. If another
    migration landed on `main` meanwhile, delete your migration folder and create it again, so it
    is dated after the newest one. Then run the tests again.
- **Before every merge:** merge `main` into the branch, fix any conflict by keeping both sides'
  changes, and run `npm run typecheck`, `npm run lint` and `npm test`.

## Texts

Texts live in one file per area: `messages/ar/<area>.json` and `messages/en/<area>.json`, loaded by
`messages/<locale>/index.ts`. Use `node scripts/messages.mjs changes.json`; the first part of each
key names the area file (`booking.title` goes to `booking.json`). A new area also needs its import
in both `index.ts` files; the areas planned above already have theirs.
