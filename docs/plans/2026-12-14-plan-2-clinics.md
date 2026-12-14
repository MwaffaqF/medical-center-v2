# Plan 2: Clinics and configuration

Date: 2026-12-14
Design: [`docs/specs/2026-12-09-medical-center-v2-design.md`](../specs/2026-12-09-medical-center-v2-design.md), §14 item 2.

**Goal:** the owner creates and runs clinics from the console, and a clinic's manager sets up everything a patient will later see:
- clinics, their first manager and their staff;
- the clinic's profile, settings and branding (logo, colours, photos);
- specialties, doctors with photos, booking types and prices;
- WhatsApp message templates.

Nothing a patient books yet. That starts in Plan 3 (availability) and Plan 4 (website and booking).

## Rules for every slice

Plan 1's rules still apply: one slice per pull request ("Plan 2 · Slice N: …"), unit tests for every rule and refusal, browser tests in both address modes, lint, typecheck and build, all texts in the message files, logical properties only, no database client in pages or actions, no secrets in the repository or in chat.

Two more:
- **Every write is audited**, with the clinic it belongs to.
- **Clinic data goes through `scopedDb(clinicId)`.** The console uses `unscopedDb` only for platform tables (Clinic, User, ClinicMember lookups across clinics) and passes the clinic it manages to `scopedDb` for everything else.

## Slices

### Slice 1: Clinics and staff in the console

- **Clinics page** (`/clinics`): every clinic with its address, status, number of staff and creation date; search by name or address.
- **New clinic:** Arabic and English names, address (checked against the address rules and the reserved words), and its first manager (name and email).
  - A new manager account gets a **temporary password, made by the server and shown once** to the owner, who passes it on. It must be changed at first sign-in.
  - If the email already has a staff account, that account is added to the clinic and keeps its password.
  - A platform admin account can never be made clinic staff.
- **Clinic page** (`/clinics/{id}`):
  - **suspend** (with a reason) and **reactivate**;
  - **staff:** add a manager or receptionist, change a role, deactivate and reactivate, and **reset a password** (a new temporary one, shown once; the person is signed out everywhere);
  - recent activity for this clinic from the audit log.
- The console's home page shows the number of clinics by status, with a link to the list.

### Slice 2: Clinic profile and settings

- New clinic fields (design §5.2): slogan, about, contact phone, WhatsApp number, address, map link, opening hours, country code, default language, booking rules (time step, minimum notice, how far ahead), website numbers (years, patients), privacy text.
- **Dashboard → Settings** for managers, in sections (profile, contact, booking rules, website).
- The demo seed gets DentaLine's texts from v1.
- The clinic's website shows its name, slogan and contact details (the full website is Plan 4).

### Slice 3: Staff in the dashboard

- **Dashboard → Staff** for managers: add a receptionist or another manager, reset a receptionist's password (shown once), deactivate and reactivate.
- A manager cannot remove or demote the clinic's last active manager, nor deactivate themselves.

### Slice 4: Images and branding

- **Vercel Blob** storage. *The owner adds a Blob store in Vercel (free) before this slice is merged; the pull request explains the clicks.*
- Image upload ported from Matjari: shrink in the browser, re-encode on the server (`sharp`, WebP, no EXIF), size limits, old files deleted when replaced. *Built without an `ImageUpload` table: each upload is processed and saved in one server step, so the browser never sends an image address and a clinic can only point at files the server stored in its own folder.*
- **Branding** in the dashboard: primary and secondary colours, logo, dark logo, cover, show-name flag, gallery photos (up to 8, in order, with captions; Plan 4's website can show them as the slider).
- **The colour engine** (design §9): readable shades, dark-mode rules, contrast tests. Applied on the server so the default colours never flash.

### Slice 5: Specialties

- Dashboard → Specialties: Arabic and English names, address slug, descriptions, icon, order, active.
- *As built: "Auto" picks an icon from the name; a specialty a doctor uses can be hidden but not deleted; the website lists shown specialties; the demo clinic gets v1's five dental specialties.*

### Slice 6: Doctors

- Dashboard → Doctors: names, address slug, titles, round photo, bios, qualifications, languages, gender, years of experience, specialties (one marked primary), order, active.
- *As built: a new doctor opens straight on their page to add the photo; with no specialty marked main, the first ticked one is; the database allows one main specialty per doctor; the website lists shown doctors with their main specialty; the demo clinic gets v1's four doctors.*

### Slice 7: Booking types and prices

- The `Currency` table (SYP first, then USD) and the clinic's currency.
- Per doctor: Visit, Re-visit and Session, each with its length, price and on/off.
- One money parser that accepts Arabic-Indic digits and thousands commas.
- *As built: currencies are filled by the migration (no seed needed) and are read-only to clinic code; the currency is chosen in Settings → Booking rules, and changing it keeps the typed numbers; a new doctor gets v1's defaults (visit 30 min, re-visit 20 min, session 60 min and off), with no price until one is typed; the website shows each doctor's visit price; the demo doctors get v1's prices.*

### Slice 8: WhatsApp templates

- The five templates (confirmation, reminder, rescheduled, cancelled, request follow-up) in Arabic and English, with the placeholders from v1 and a preview.
- Defaults from v1 are created with each new clinic.
- *As built: Dashboard → WhatsApp messages; existing clinics got the defaults through the migration; unknown placeholders are refused; "Restore the original text" puts v1's wording back. Sending (with real appointments) comes with Plans 4 and 5.*

## Waiting on the owner's go-ahead

- **Support mode** (design §6.3: the owner opens any clinic's dashboard with full rights). It needs two-factor sign-in for the console first, which the owner postponed on 2026-12-12. Both come together in one slice when the owner asks for them, and must exist before real clinics go live.

## After Plan 2

Plan 3 (availability and slots) builds on the doctors and booking types from this plan.
