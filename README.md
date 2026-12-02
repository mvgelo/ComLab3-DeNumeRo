# DiNumeRo: Computer Laboratory 3

QR-code attendance and electronics borrowing system for Computer Laboratory 3. Next.js (App Router) + Supabase (Postgres, Auth).

## Who uses it

| Role | Where | What they do |
| --- | --- | --- |
| Student | `/user` (public kiosk) | Scan an ID QR or enter details; record attendance for a class, borrow a device, return a device (needs admin approval), see pending loans. |
| Teacher, parent, guest | `/user` | Teachers and parents record a visit. Guests record a visit or borrow a device with an administrator PIN. |
| Teacher (staff login) | `/admin/sessions` and records limited to their assignments | Start or schedule classes, watch live attendance, export CSV, request teaching assignments. |
| Administrator (staff login) | `/admin/today` and everything else | Approve returns, manage students, staff, subjects, equipment, school choices, transaction times, approval PIN; review and delete records. |

Every staff member can change their own password at `/admin/account`.

## How the main flows work

- **Attendance.** A student picks a running or scheduled class (or an official subject when none is listed). The server decides Present or Late from the class start and its late-after setting. One record per student, subject and day.
- **Borrowing.** A student scans or types a device code, gives at least two contact methods and a return date from today up to 30 days ahead. Students with an overdue device cannot borrow another. Guests need an administrator PIN.
- **Returning.** Anyone can start a return, but it only completes with an administrator's approval QR or PIN. Administrators can also approve from the dashboard. Approval QR codes can be replaced from the Approval QR dialog; the old code stops working immediately.
- **Retention.** A daily database job removes expired student registrations and old records.

All rules are enforced in Postgres (functions, triggers, row-level security). The Next.js routes validate input, apply rate limits and call those functions.

## Project structure

```
app/
  page.tsx, login/         welcome carousel with role picker; staff login
  user/                    kiosk: useKiosk.ts (state and API calls), screens.tsx, devices.tsx, types.ts
  admin/                   today, records, sessions, students, users, subjects, school choices,
                           transaction times, approval PIN, teacher requests, account
  api/
    kiosk/                 public kiosk writes (rate limited)
    admin/                 staff-only routes
    student/ equipment/ subjects/   public read-only lookups
  components/              shared UI: scanner, tables, QR cards, dialogs (ui/Modal, ui/Toast, ui/Skeleton)
  styles/                  kiosk.css, admin.css (globals.css holds tokens and shared components)
lib/
  supabase/                browser and server clients
  staff.ts                 requireAdmin, requireStaff, serviceClient
  routes.ts                public paths and rate-limit rules used by proxy.ts
  request-security.ts      origin, body-size and rate-limit checks
  api.ts                   fail() and NO_STORE for route handlers
  http.ts                  sendJson() for browser calls that send a JSON body
  pin-limit.ts             shared limit on approval-PIN guesses
  school.ts                grades, loan limit, Philippine-date helper
  csv.ts, validation.ts, loan-errors.ts, kiosk-student.ts, approval-pin.ts, ...
supabase/
  migrations/              run in numeric order
  checks/                  verify-migrations.sql
proxy.ts                   request validation, rate limits, session check
tests/                     unit tests and in-memory PostgreSQL tests
```

## Setup

1. Copy `.env.example` to `.env.local` and fill in the Supabase values. `SUPABASE_SERVICE_ROLE_KEY` is server-only. Set `APP_ORIGIN` to your public address in production.
2. Apply migrations `0001`–`0005` and `0007`–`0015` in numeric order. `0006` is the older maintenance schedule that `0010` replaces. `0010` needs the `pg_cron` extension.
3. Run `supabase/checks/verify-migrations.sql` and review the output.
4. Create the first administrator in Supabase Auth, then add a matching row in `profiles` with role `Admin`. Further staff are created from Staff accounts.
5. `npm ci`, then `npm run dev` and open http://localhost:3000.

## Checks

```
npx next typegen && npx tsc --noEmit
npm run lint
node --test tests/*.test.cjs
node tests/database-security.cjs
node tests/workflow-database.cjs
node tests/management-database.cjs
node tests/scheduling-roles-database.cjs
npm run build
```

## Where things go

- New SQL change: add the next numbered file in `supabase/migrations/`. Never edit one that has been applied.
- Staff-only route: start with `requireStaff()` or `requireAdmin()` from `lib/staff.ts`.
- Public route: add it in `lib/routes.ts`, not in `proxy.ts`.
- Grades, loan limits and similar shared values: `lib/school.ts`.
- Error responses and cache headers in routes: `fail()` and `NO_STORE` from `lib/api.ts`. JSON requests from the browser: `sendJson()` from `lib/http.ts`.

## Security notes

- Kiosk write routes share one rate limit per client IP. Behind a proxy, set `RATE_LIMIT_IP_HEADER` to a header your ingress overwrites, otherwise all kiosks share one bucket.
- The administrator PIN is six digits and protected by that rate limit and a separate PIN-attempt limit. Prefer the approval QR where possible, and replace it if it may have been photographed.
- Student and approval QR codes are credentials. Treat printed copies accordingly.
- Self-reported kiosk attendance is a convenience record, not proof of identity.
