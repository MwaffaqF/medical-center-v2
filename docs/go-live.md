# Going live with the pilot clinic

This guide takes the platform from "testing" to "a real clinic uses it every day". You do everything
on Vercel and in the console; nothing runs on your own computer. Your console's **Go live** page
(menu → **Go live**) shows which steps are done, and updates by itself.

> Never send me (or anyone) a secret value. Secrets go only into Vercel's **Environment Variables**,
> typed by you, for **Production** only. After changing a setting, **redeploy** (Deployments → ⋯ →
> Redeploy).

## 1. Lock the console (two-step sign-in)

1. Make a 40-character password of letters and numbers with your password manager. Keep it in your
   private note.
2. Vercel → **Settings** → **Environment Variables** → add `SECRETS_KEY` with it. Redeploy.
3. Sign out of the console and sign in again. Scan the QR code with an authenticator app on your
   phone (Google Authenticator, Microsoft Authenticator or 2FAS) and type the code.

Never change `SECRETS_KEY` later. Lost phone: see `docs/deploy-vercel.md` (`SEED_ADMIN_RESET_2FA`).

## 2. Turn on the booking form's bot check (Cloudflare Turnstile)

It stops robots from filling the website's booking form. It is free and needs no card.

1. Sign up at <https://dash.cloudflare.com/sign-up> (free plan). You don't need to move your domain
   to Cloudflare.
2. In the Cloudflare dashboard, open **Turnstile** → **Add widget**.
   - **Widget name:** `Medical Center booking`.
   - **Hostnames:** your Vercel address, e.g. `medical-center-v2.vercel.app`. Later, when you have
     a domain, add it here too (the main domain covers its subdomains).
   - **Widget mode:** **Managed**. Click **Create**.
3. Cloudflare shows a **Site Key** and a **Secret Key**. On Vercel, add them as
   `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (Production only). Redeploy.
4. Open a clinic's booking page: a small "verifying you are human" box appears above the button.

## 3. Remove the demo from the live system

1. Vercel: set `SEED_DEMO` to `false`, and **delete** `SEED_DEMO_PASSWORD` if you added it.
2. Console → **Clinics** → **DentaLine** → **Suspend** (reason: "demo"). Its website then shows
   "temporarily unavailable" and its demo accounts can no longer sign in.
3. Redeploy.

The platform home page still links to the demo; we can remove or replace that link when you want.

## 4. Set up the real clinic

You (console):
1. **Clinics** → **New clinic**: Arabic and English names, the address (e.g. `alnour`), the
   manager's name and email. Copy the temporary password shown once and give it to the manager in
   person or by phone, not in a group chat.

The clinic's manager (clinic dashboard, after changing the temporary password):
2. **Settings:** phone, WhatsApp number, address, map link, opening hours, booking rules (slot step,
   minimum notice, how far ahead), and the clinic's own **privacy notice** (see step 6).
3. **Branding:** logo, colours, cover photo, photo slider.
4. **Specialties**, then **Doctors:** each doctor with photo, specialties, and the length and price of
   Visit, Re-visit and Session.
5. **Availability:** working periods for the coming weeks ("copy previous week" helps).
6. **Staff:** a receptionist account for each person at the front desk (each gets a temporary
   password).
7. **WhatsApp messages:** check the message templates read the way the clinic speaks.

When every line of the clinic's card on the **Go live** page is ticked, the website is ready to share.

## 5. Train the staff (about one hour)

Print or share the guides in `docs/training/`:
- `reception-ar.md`: the front desk (the day's list, calendar, new appointment, call-back requests,
  statuses, cash).
- `manager-ar.md`: the manager (doctors, prices, working hours, staff, closing the cash day,
  reports).

Do a practice morning together: book three test appointments, move one, check one in, take a cash
payment, mark one as no-show, close the cash day. Then cancel the test appointments.

## 6. Decisions only you can make

- **Vercel plan.** The free Hobby plan is for non-commercial use. While the pilot clinic uses the
  platform for free, Hobby is a grey area; once a clinic pays you, Vercel expects the **Pro** plan
  (paid monthly, needs a payment card). Decide before the clinic pays.
- **Legal check** (v1 spec §17), ideally with a local lawyer: Syria's personal data law (Law No. 12
  of 2024), whether hosting in Frankfurt is allowed, the consent wording, and any rules on publishing
  doctors' profiles and prices online.
- **Privacy notice.** Every clinic website has a privacy page. Until the clinic writes its own text
  (dashboard → Settings), it shows a general template. Replace it after the legal check. It must
  say that the platform can access the clinic's data for support.
- **Domain.** You can launch on the vercel.app address and switch later without losing data
  (`docs/deploy-vercel.md` → "Switching to a real domain"). Buying a domain usually needs a card.

## 7. The first day

- Be reachable on WhatsApp for the front desk.
- Have the clinic keep its old paper book open for the first week, as a backup.
- At the end of the day the manager closes the cash day and checks the total against the drawer.
- Tell me anything that felt slow or confusing; small fixes are quick.
