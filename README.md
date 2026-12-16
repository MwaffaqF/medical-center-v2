# Medical Center v2

A multi-clinic booking and website platform for medical clinics, in Arabic and English. Each clinic gets its own website where patients book without an account, and a dashboard for reception and managers. The platform owner runs an admin console.

- **Brief:** [`docs/BRIEF.md`](docs/BRIEF.md)
- **Design (approved):** [`docs/specs/2026-12-09-medical-center-v2-design.md`](docs/specs/2026-12-09-medical-center-v2-design.md)
- **Plans:** [`docs/plans/`](docs/plans/)
- **Putting it online:** [`docs/deploy-vercel.md`](docs/deploy-vercel.md)

## Stack

- Next.js 16 (App Router), React 19 and TypeScript strict, in one app.
- PostgreSQL (Neon in production) through Prisma 7 with the pg adapter.
- Tailwind CSS 4 with logical properties only, `next-intl` (Arabic default) and `next-themes`.
- Vitest against a real test database, and Playwright in both address modes.
- Hosted on Vercel (`fra1`).

Next.js 16 differs from older versions: it uses `proxy.ts`, not `middleware.ts`. Read `node_modules/next/dist/docs/` before using an API.

## Sections and addresses

| Section | Subdomain mode | Preview mode (`PREVIEW_PATH_ROUTING=true`) | Internal prefix |
|---|---|---|---|
| Platform home page | `ROOT_DOMAIN` | `/` | `/m` |
| Admin console | `admin.ROOT_DOMAIN` | `/_admin` | `/a` |
| Clinic dashboard | `staff.ROOT_DOMAIN` | `/_staff` | `/d` |
| Clinic website | `{clinic}.ROOT_DOMAIN` | `/_c/{clinic}` | `/c/{clinic}` |

How routing works:
- `proxy.ts` picks the section and rewrites the request to its internal prefix.
- Internal prefixes return 404 when requested directly.
- Clinic websites carry the language in the path (`/ar`, `/en`); the other sections use the `NEXT_LOCALE` cookie.
- Build every link with `server/routing/urls.ts`, never by hand.

## Working locally (developers and cloud sessions)

Requirements: Node 22 and PostgreSQL 16. `docker compose up -d` starts one, and also creates the `medical_center_test` database.

1. Set up the project:

   ```bash
   cp .env.example .env
   npm ci
   npx prisma migrate dev
   npx prisma db seed
   ```

2. Start the app with `npm run dev`. In subdomain mode, open:
   - `http://mc.localhost:3000` (home page)
   - `http://admin.mc.localhost:3000` (console)
   - `http://staff.mc.localhost:3000` (dashboard)
   - `http://dentaline.mc.localhost:3000` (demo clinic)

### Checks (all must pass before a pull request)

| Command | What it runs |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | `next typegen` and `tsc` |
| `npm test` | Unit tests. They use `TEST_DATABASE_URL`, whose name must end in `_test`. |
| `npm run test:e2e` | Browser tests: subdomain mode, then preview path mode |
| `npm run build` | Production build |

### Texts

All user-facing copy lives in `messages/ar/<area>.json` and `messages/en/<area>.json` (one file per area). Add or change texts with a JSON file of changes and the script, not by hand-quoting in a shell:

```bash
node scripts/messages.mjs changes.json
```
