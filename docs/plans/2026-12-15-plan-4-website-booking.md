# Plan 4: Website, design refresh and online booking

Design spec §9 (branding and look), §5.3 (double-booking guard) and §14 (Plan 4). The owner's design feedback (2026-12-15): the site and dashboard are too plain, have no colour or motion, the sections need better arrangement, and the menu is basic and hard to use.

Plan 4 ships as **two pull requests**, so the owner can see and react to the new look before the booking flow is built on it:

- **Part A, design refresh:** Slices 1–4.
- **Part B, pages and booking:** Slices 5–8.

Each slice has unit tests and browser tests in both address modes, and passes lint, type check, build and the design check.

## Design direction

**Subject.** A neighbourhood specialist clinic in Syria (the pilot is a dental clinic). Its visitors are mostly families on phones, reading Arabic first. The website's job is to build trust, then get a person to a free time with the right doctor in a few taps. The dashboard's job is fast daily work for reception.

**What makes it this clinic's site, not a template:**

- **The arch.** v1's signature shape (a tooth crown, the logo's shield) frames the hero photos and repeats in small places: the booking card's top, the active menu item. Doctor portraits stay round (owner's answer).
- **Live availability as the hero's second voice.** Next to the clinic's name, the hero shows the next real free times ("Next free time: tomorrow 10:20 with Dr. Lama"), built from Plan 3's free times. A visitor sees at once that booking is real and close.
- **The clinic's colour, used as colour.** The clinic's brand colour fills a full-width band (specialties) and the hero's arch backing. Its soft tints wash the page sections in turn, so the page reads as one clinic's place. Dark mode uses a deep shade of the same hue, never a bright block on black.

**Colour (DentaLine example; every clinic's own colours replace these):**

| Token | Role | Light | Dark |
|---|---|---|---|
| brand-50 | section wash | tint of brand | deep brand shade |
| brand-600 | buttons, links (contrast-checked) | from brand | soft light tint |
| brand-900 | ink headings on washes | deep brand | light tint |
| ink | secondary colour: body text, footer | clinic secondary | slate tint |
| paper | page | near-white with the brand hue | deep navy with the brand hue |

**Type.** One family, Readex Pro, for Arabic and Latin (as now). The hierarchy comes from scale and weight:
- light 300 for large headings;
- regular for body;
- medium for names and buttons.

The scale is 1.25 (mobile) to 1.333 (desktop). Body text is 17 px, with lines under 70 characters.

**Layout (home):**

```
┌ header: logo · Specialties  Doctors  Contact · lang · theme · [Book] ┐  slims on scroll
│                                                                      │
│  ╭──────╮   Clinic name (light, large)                                │
│  │ arch │   slogan                                                    │
│  │photo │   ┌ next free times: chips → doctor + time ┐                │
│  │slider│   └──────────────────────────────────────── ┘  [Book]       │
│  ╰──────╯   12 years · 8,000 patients (count up once)                 │
├─ brand band: specialties as icon tiles, horizontally scrolling on phones ─┤
│  doctors: round portraits, next free time, Book (swipe on phones)    │
│  about + contact: hours, address, map, WhatsApp, call                │
└ footer: name, links, privacy ─────────────────────────────────────────┘
phone: menu button opens a full sheet; a booking bar sits at the bottom
```

Text is aligned to the reading start (right in Arabic, left in English). Only the hero's text column centres on phones.

**Motion (all off when the device asks for reduced motion):**
- one page-load sequence: the arch opens (clip-path), then the name and the free-time chips rise;
- the hero slider and the counting numbers;
- the header slims when you scroll;
- page changes use view transitions;
- the booking confirmation draws a check mark.

Section reveals are a light fade, one per section, not per card.

**Dashboard:**
- a side menu grouped by job (Today; Schedule: availability; Clinic: doctors, specialties, messages; Settings: staff, branding, settings), with icons;
- on phones the side menu becomes a drawer, opened from a menu button;
- the clinic's colour tints the menu's active item and the page header;
- each page opens with a header (title, one-line help, main action);
- light and dark.

## Part A: design refresh

### Slice 1: Colour engine and tokens
- Extend `lib/brand-colors.ts` to build a full shade scale (50–950) from each colour, plus page neutrals tinted with the brand hue, for light and dark. Contrast is unit-tested: button text 4.5:1, links 4.5:1 on page and cards, buttons 3:1 against the page.
- Website, dashboard and console read the same tokens. The dashboard uses the clinic's colours; the console keeps the platform's teal.
- Pin Node to `22.x` in `package.json` (Vercel warned it would otherwise jump to the next major on its own).

### Slice 2: Website shell
- Header with the clinic logo or name, links to the page sections (Specialties, Doctors, Contact), the language and theme switches, and a Book button. It slims on scroll.
- On phones: a menu button opens a full-screen sheet with the same links (focus trapped, closes with Escape and on link tap). A booking bar is fixed to the bottom of the screen.
- Footer with the clinic name, contact links and the privacy link.
- View transitions between pages.

### Slice 3: Home page
- The arch hero with the photo slider (swipe, arrows, auto-advance that pauses on hover and on focus, progress lines).
- The next free times: up to three chips, one per doctor, with day and time.
  - They come from the free-time engine with the public rules (2 hours' notice, 30 days ahead).
  - Each chip links to that doctor's booking (Part B). Until then it links to the doctor's section.
- Counting numbers (years, patients) when the clinic set them.
- Specialties on a brand band; doctors as a swipeable row with each doctor's next free time; about; contact with hours, address, map link, WhatsApp and call buttons.

### Slice 4: Dashboard shell
- The grouped side menu with icons, the phone drawer, the clinic-tinted active item, and a page header component used by every dashboard page.
- The dashboard home ("Today") shows today's working doctors and their periods, as a first useful screen.

### Part A as built

- **Colour engine** (`lib/brand-colors.ts`): one or two brand colours build the whole palette, light and dark, including the page background, cards, borders, washes and the band colour. Unit tests check every pairing for readable contrast.
- **Website shell** (`components/site/`): the header slims as you scroll; on phones a full-screen menu opens and the language switch stays in the header. A fixed bottom bar on phones holds Book and Call. The footer uses the band colour. Until Part B, Book goes to the contact section.
- **Home page**: an arch-shaped hero with the photo slider; the next free times (`server/clinics/public-times.ts`, which only sends times and doctor ids, and only for doctors already on the page); counting numbers; a specialties band; doctor cards with each doctor's next free time; about and contact.
- **Dashboard shell** (`components/staff/staff-nav.tsx`, `page-header.tsx`): the side menu groups pages (Schedule, Clinic, Setup) and shows icons. Managers alone see Clinic and Setup. The clinic's colour marks the current page. On phones and tablets the menu slides in from the side. Every dashboard page uses the same page header.
- **Today** (`server/clinics/today.ts`): the dashboard home lists today's working doctors, each with a day timeline, their hours and how many patients are booked. With nobody working, it points to working hours.
- Browser tests open the dashboard menu through `staffMenu(page)`, because the tests run at phone width.
- Node is pinned to `22.x`, which stops Vercel's "auto-upgrade" warning.

### Part A, second pass (owner feedback: "more modern or active", and the admin screens were left out)

- **Shared signed-in layout** (`components/app-shell/`): the staff dashboard and the platform console now share the side menu, the phone menu, a frosted top bar, number cards (`stat-card.tsx`) and a page-change glide (the `template.tsx` files).
- **Console**: the home page shows number cards and the newest clinics. The clinics list is a grid of cards, each in its clinic's own colour (only checked `#RRGGBB` values reach the page). The clinic page shows the clinic's mark.
- **Sign-in and password pages** (`components/auth/auth-layout.tsx`): a coloured welcome panel with drifting shapes, and the form on a card.
- **Motion**: `components/reveal-observer.tsx` makes sections and cards glide in on scroll in every browser, iPhone Safari included (CSS scroll timelines do not run there). The website hero has a bigger name, drifting brand-coloured shapes, live dots beside free times, and cards that lift. Timeline bars grow in. Under reduced motion none of this moves, and without JavaScript everything shows.

## Part B: pages and booking

### Slice 5: Pages
- Specialties, one specialty (its doctors), doctors, doctor profile (bio, qualifications, languages, booking types with price and length, next free times), contact and privacy.

### Slice 6: Search and phones
- Titles and descriptions, `hreflang`, sitemap, robots, schema.org (`MedicalClinic`, `Physician`), link previews.
- Home-screen install for the website (manifest and icons in the clinic's colours).

### Slices 5–6 as built

- **Pages** (`app/(clinic)/c/[clinic]/[locale]/`): `specialties`, `specialties/[specialty]`, `doctors`, `doctors/[doctor]`, `contact`, `privacy`. Each inner page opens with a heading on the clinic's wash with breadcrumbs (`components/site/page-heading.tsx`). Doctor and specialty cards are shared with the home page (`doctor-card.tsx`, `specialty-tile.tsx`, `contact-section.tsx`); the whole card opens its page. The header and phone menu link to the pages and mark the current one; the language switch keeps the visitor on the same page.
- **Doctor profile**: bio, qualifications (one per line), languages, specialties, booking types with length and price ("ask the clinic" when empty), the free times of the next three days with free times (`findDoctorFreeTimes` in `server/clinics/public-times.ts`, same public rules as the home page), and "Book with …" to `/{locale}/book?doctor={id}` (the address agreed with the booking workstream). The home page's free-time chips open the doctor's profile.
- **Search** (`server/seo/`): every page has its title, description, canonical address, `hreflang` for Arabic, English and x-default, and Open Graph / X previews (the doctor's photo on a profile, else the cover). schema.org JSON-LD: `MedicalClinic` on every page, `Physician` on profiles, `BreadcrumbList` on inner pages.
- **Site files** (route handlers under `app/(clinic)/c/[clinic]/`): `/sitemap.xml` (both languages, hreflang links, shown doctors and specialties only), `/robots.txt` (closed while the clinic is suspended), `/manifest.webmanifest` and `/icon/{180,192,512}` (the logo on the clinic's page colour, or the arch on its band colour, drawn with sharp). The proxy now lets these three top-level file names through on a clinic's own host.
- **Privacy page**: a plain template (what is collected when booking, why, who sees it, cookies, choices). The owner should check it fits each clinic.

### Slice 7: Booking flow
- Doctor, then booking type (with price and length), then a month calendar (days with free times are marked), then a time, then details (name, phone with +963 default, optional note), then confirm.
- **Server, per design §5.3:**
  - in one transaction, take a per-doctor lock (`pg_advisory_xact_lock`);
  - re-run the slot engine for that exact time;
  - match or create the patient (phone plus name, v1's `lib/names.ts`);
  - insert the appointment as `pending`.
  - The exclusion constraint from Plan 3 is the last guard. A taken time gives "This time was just taken, please choose another."
- **Limits:** per IP and per phone (database rate limit).
- **Cloudflare Turnstile:** used when the owner adds its keys on Vercel; off without them. The tests use Cloudflare's published test keys.
- **Confirmation page:** reference code, details, a WhatsApp button to the clinic with the details filled in, and "Add to calendar" (`.ics`). The confirmation check mark animates.
- **Re-visit:** booked without a completed visit with the same doctor, it is flagged, not blocked (v1 rule).

### Slice 8: Requests and reception view
- A doctor with no free time in the booking window shows "Request a call back" instead: preferred date and period, name, phone and note. This creates a `BookingRequest`.
- Dashboard home lists the newest website bookings and requests, so reception sees them before Plan 5's full reception screens.

## Not in Plan 4

- Reception's calendar, appointment panel, status changes, notifications and push. These are Plan 5.
- Patients can't cancel or reschedule online (v1 rule).
