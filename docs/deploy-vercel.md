# Putting Medical Center v2 online (Vercel + Neon)

This guide puts the platform on the internet without running anything on your own computer. Everything happens on two websites: **GitHub**, where the code lives, and **Vercel**, which runs the app and also creates the database and photo storage for you.

Everything here works on the free plans, with no payment card.

> Vercel's free **Hobby** plan is meant for non-commercial use. It is fine while we build and test. Before a real clinic starts using the platform, we decide whether to move to Vercel Pro (Plan 7).

## What you get at the end

One free address, for example `medical-center-v2.vercel.app`. The whole platform lives on it:

| Address | What it is |
|---|---|
| `https://<your address>/` | The platform's home page |
| `https://<your address>/_admin` | Your admin console |
| `https://<your address>/_staff` | The clinic dashboard (for clinic staff) |
| `https://<your address>/_c/dentaline` | The DentaLine demo clinic's website |

Later, when you buy a domain, these become `admin.yourdomain`, `staff.yourdomain` and `dentaline.yourdomain` (see [Switching to a real domain](#switching-to-a-real-domain)).

---

## Step 1. Prepare two values (in a private note)

- **Project name**: the name of the project on Vercel, e.g. `medical-center-v2`. Your address becomes `medical-center-v2.vercel.app` if the name is free.
- **Audit salt**: a long random text, at least 32 characters. Use your password manager's generator (Bitwarden, 1Password, iCloud Keychain, Google Password Manager…) to make a **40-character password of letters and numbers only**.
  - The app uses it to scramble visitors' IP addresses in the activity log.
  - **Never change it later.** A new salt breaks that history.
  - Don't send it to anyone, including me.

## Step 2. Import the project on Vercel

1. Go to <https://vercel.com> and sign up with **Continue with GitHub**. When asked, allow Vercel to see the `medical-center-v2` repository.
2. Click **Add New…** → **Project**.
3. Find `medical-center-v2` and click **Import**.
4. **Project Name**: type the name from step 1.
5. **Framework Preset** should already say **Next.js**. Leave **Root Directory**, **Build Command** and **Output Directory** as they are.

   The project has its own build script. For the live site it prepares the database tables, then builds the app. Builds for pull requests never touch the database.
6. Open **Environment Variables** and add each of these. Type the name on the left and the value on the right, then click **Add**.

| Name | Value |
|---|---|
| `ROOT_DOMAIN` | Your Vercel address **without** `https://`, e.g. `medical-center-v2.vercel.app` |
| `PREVIEW_PATH_ROUTING` | `true` |
| `AUDIT_SALT` | Your 40-character random text from step 1 |
| `TRUSTED_PROXY_HOPS` | `1` |
| `SEED_DEMO` | `true` (adds the DentaLine demo clinic) |

7. Click **Deploy**.

   **This first deployment is expected to fail** at the database step, because there is no database yet. That is fine; the next step adds one.

## Step 3. Create the database (Neon, inside Vercel)

1. Open your project on Vercel → **Storage** tab → **Create Database**.
2. Choose **Neon** (Serverless Postgres) → **Continue**. Accept Neon's terms if asked; the free plan needs no card.
3. **Region**: choose **Frankfurt (eu-central-1)**. The app runs in Frankfurt too, so they sit next to each other and pages load fast.
4. **Name**: `medical-center-db`. Click **Create**.
5. When asked which environments to connect, tick **Production only** and untick **Preview** and **Development**. Then click **Connect**.

   This keeps builds for pull requests away from the real database.
6. Vercel adds the database settings to the project for you, such as `DATABASE_URL` and `DATABASE_URL_UNPOOLED`. You don't need to copy or paste any of them.

   If you see different names, tell me **the names only**, never the values.

## Step 4. Create the photo storage (Vercel Blob)

Logos, cover photos, gallery photos and (later) doctor photos are stored here. The free plan is enough.

1. In the project → **Storage** → **Create Database** → **Blob** → **Continue**.
2. **Name** `medical-center-images`, **Region** Frankfurt. If Vercel asks about access, choose **Public** (the photos are for the clinic websites). Click **Create**.
3. Connect it to **Production only**.
4. Check: project → **Settings** → **Environment Variables** now lists `BLOB_STORE_ID` (or, on older connections, `BLOB_READ_WRITE_TOKEN`). Vercel added it; you never type or copy it. You do not need to tick "Add a read-write token".
5. Redeploy (step 5), so the site picks up the storage.

Without this storage the site still works, but saving a photo in the dashboard shows "Photo storage is not set up yet".

## Step 5. Deploy again

1. Open the **Deployments** tab.
2. On the newest deployment, click **⋯** → **Redeploy** → **Redeploy**.
3. Wait a few minutes. It should finish with a green **Ready**.
4. Click **Continue to Dashboard**. Under **Domains**, check the address Vercel gave the project.

   If it is **not exactly** what you typed in `ROOT_DOMAIN` (for example, the name was taken and Vercel added letters), fix `ROOT_DOMAIN` as described in the next section.

## Step 6. Try it

- `https://<your address>/`: the platform home page, in Arabic. Try the **English** button and the theme button (sun/moon).
- `https://<your address>/_c/dentaline`: the demo clinic's website. It opens in Arabic, and **English** switches its address to `/en`.
- `https://<your address>/_admin` and `/_staff`: placeholders for now. Sign-in arrives in Slice 3.

Use the main address shown under **Domains**. The extra addresses Vercel makes for each pull request only show the home page.

---

## Changing a setting, then redeploying

A change to a setting takes effect on the next deployment, not on the running site. So redeploy after every change:

1. Project → **Settings** → **Environment Variables**.
2. Find the variable, click **⋯** → **Edit**, change the value, **Save**.
3. **Deployments** → **⋯** on the newest deployment → **Redeploy**.

Redeploying is safe. The database is only updated, never wiped, and the demo clinic is only added if it is missing.

## Settings added in later slices

Each pull request that needs a new setting says so. You add it on Vercel (Production only), then redeploy.

- **Slice 3:** your super admin account.
  - `SEED_ADMIN_EMAIL`: the email you will sign in with.
  - `SEED_ADMIN_PASSWORD`: a temporary password, **at least 10 characters**. You are asked to change it at your first sign-in. After that, delete this setting on Vercel: the account is created only once, and a later deployment never changes its password.
  - Optional, `SEED_DEMO_PASSWORD` (at least 10 characters): adds two demo accounts to the DentaLine clinic, `manager@dentaline.example` and `reception@dentaline.example`, both with this password. They are for showing the product, so they are not asked to change it.
  - If a password is shorter than 10 characters, or only one of the two admin settings is set, the deployment fails on purpose and the build log says why.
- **Plan 2, Slice 4 (images and branding):** no setting to type. Only the photo storage from step 4 must exist and be connected, which adds `BLOB_STORE_ID` by itself.
- **Plan 7, Slice 1 (two-step sign-in for your console):** `SECRETS_KEY`.
  - Make it like the audit salt: a **40-character password of letters and numbers** from your password manager. Keep it in the same private note.
  - **Never change or delete it later.** It locks the authenticator keys stored in the database; a new value makes every admin set up their app again (see "Lost phone" below).
  - After you add it and redeploy, your next console sign-in shows a QR code. Scan it with an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or 2FAS), then type the 6-digit code. From then on, every console sign-in asks for a code from the app.
  - Clinic staff are not affected: the clinic dashboard signs in as before.
  - **Lost phone:** add `SEED_ADMIN_RESET_2FA` with your admin email, then redeploy. Your next sign-in shows a new QR code. Then **delete** `SEED_ADMIN_RESET_2FA` and redeploy once more.
- **Plan 4:** the Cloudflare Turnstile keys, for the booking form's bot check.

## Switching to a real domain

When you buy a domain (for example `example.com`):

1. **Buy the domain** at a registrar such as Namecheap or Porkbun. This usually needs a card; payment cards from Syria are often refused, so plan for that.
2. **Add it on Vercel:** project → **Settings** → **Domains** → **Add**. Add `example.com`, then add `*.example.com`. The star covers `admin.`, `staff.` and every clinic's address.
3. **Point the domain at Vercel.** Vercel asks for its own nameservers, usually `ns1.vercel-dns.com` and `ns2.vercel-dns.com`. Enter them in the domain's **Nameservers** setting at your registrar. Vercel shows **Valid** after a few minutes to a few hours.
4. **Change two settings:** `ROOT_DOMAIN` becomes `example.com` (no `https://`, no `www`), and `PREVIEW_PATH_ROUTING` becomes `false`.
5. **Redeploy.**

The addresses then become:
- `https://example.com`: the platform home page;
- `https://admin.example.com`: your console;
- `https://staff.example.com`: the clinic dashboard;
- `https://dentaline.example.com`: each clinic's website.

## If something goes wrong

- **The build fails at "prisma migrate deploy":**
  - check that the Neon database is connected to **Production** (step 3);
  - then redeploy.
- **The build fails at "Invalid environment":** the message names the setting that is missing or wrong. A common example is an `AUDIT_SALT` shorter than 16 characters.
- **A page says "Page not found" for the demo clinic:**
  - check that `SEED_DEMO` is `true`;
  - check that the address is `/_c/dentaline`;
  - then redeploy.
