# ComLab 3 System (DiNumeRo)

QR-code attendance log and electronics borrowing system for ComLab 3. Next.js (App Router) + Supabase.

## Project structure

```
app/
  page.tsx, login/        public landing and staff login
  user/                   public kiosk step flow: useKiosk.ts (logic), screens.tsx, devices.tsx, types.ts
  admin/                  today, sessions (teacher-run classes), records, students, users, subjects, transaction times, approval PIN
  api/
    kiosk/                public kiosk writes (rate limited)
    admin/                staff-only routes
    auth/ student/ equipment/ subjects/
  components/             shared UI (scanner, tables, breadcrumbs, QR cards, portals)
lib/
  supabase/               browser and server clients
  staff.ts                requireAdmin, requireStaff, serviceClient (single source for auth + service key)
  routes.ts               public paths and rate-limit rules used by proxy.ts
  request-security.ts     origin, body-size and rate-limit checks
  kiosk-student.ts        verified lookup of existing students for kiosk routes
  validation.ts, csv.ts, transaction-timing.ts, assignments.ts
supabase/
  migrations/             run in numeric order (see below)
  checks/                 verify-migrations.sql
proxy.ts                  request validation, rate limits, session check
tests/                    node --test tests/*.test.cjs ; node tests/database-security.cjs
docs/                     kiosk-feedback.md, ux-redesign.md, changelog.md (older release notes)
```

## Setup

1. Copy `.env.example` to `.env.local` and fill in the Supabase values. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only.
2. Apply migrations 0001–0005 and 0007–0013 in numeric order. Migration 0010 installs the daily student-expiry job using `pg_cron`. If already updated through 0012, apply `0013_visitor_and_teacher_portals.sql` before deploying this release. See `UPDATE-INSTRUCTIONS.txt` for the current release.
3. Run `supabase/checks/verify-migrations.sql` and review the output.
4. `npm ci` then `npm run dev`, and open http://localhost:3000.

## Checks

`node --test tests/*.test.cjs`, `node tests/database-security.cjs`, `node tests/workflow-database.cjs`, `node tests/management-database.cjs`, `node tests/scheduling-roles-database.cjs`, `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, `npm run build`.

For attendance without an active class, students choose an official subject. Scheduled sessions can also receive attendance before their start time.

## Where things go

- New SQL change: add the next numbered file in `supabase/migrations/`; never edit an applied one.
- Staff-only route: start with `requireStaff()` or `requireAdmin()` from `lib/staff.ts`.
- Public route: add it in `lib/routes.ts`, not in `proxy.ts`.
- Kiosk or dashboard types: keep them in the page folder's `types.ts`.

## Security and release notes

See `docs/changelog.md` for the production security review, release gates and historical DiNumeRo notes.
