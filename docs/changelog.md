# Change notes (moved from the old README)

## Optional strand, guest grade and section, staff sign-in QR

- Apply `supabase/migrations/0016_optional_strand_guest_details_staff_qr.sql`.
- Strand is optional for every grade level (kiosk manual entry, kiosk registration, Add student, Edit students, and the database rule). At the kiosk it is only compared with the registered account when the person chose one.
- Guests who are "Student from another school" now give their grade or year level and section as well as their LRN. Active borrowings shows the LRN in Student ID, the grade and section in Grade & section, and the school underneath.
- Staff accounts: the QR button shows the QR every staff member already has (the printed one, `ADMIN:` plus the code on their profile). Nothing is created or replaced, so printed copies keep working.
- That same QR now signs staff in at the login page (QR code tab), for administrators and teachers. At the kiosk it still only approves returns for administrators. QR codes made under My account (`STAFF:`) keep working too.
- Because the printed QR now opens a full staff session, treat printed copies as passwords. Replacing the approval QR from the Approval QR dialog also changes the QR that signs that administrator in.

## PIN sign-in without email

- Administrators sign in with their 6-digit sign-in PIN alone. Each PIN must be unique to one administrator, and saving a PIN that another administrator already uses is refused. Attempts are limited to 10 a minute across the site and 5 a minute per client.
- An administrator whose existing PIN matches another administrator's is told to sign in with their password and choose a new one.

## Kiosk self-registration, school-year groups, staff QR view, table scrolling

- Apply `supabase/migrations/0015_kiosk_registration_and_staff_qr.sql` before deploying.
- Kiosk: when someone types details whose Student ID/LRN is new to the system, a pop-up asks whether to register. **No** logs the visit without adding anyone to Registered students. **Yes** asks for contact details (at least two), registers the student, shows their QR ("Take a photo of your QR code") and offers a printed copy request. Requests appear as "Print requested" on Registered students, with a Mark printed action.
- Registered students are grouped by school year (June to May, Philippine time), newest first.
- Staff accounts: the QR action is back and shows each staff member's existing QR. Nothing new is created.
- Every table scrolls inside its own box with pinned headers; edit mode no longer squeezes or clips fields.


## Compact UI pass and staff quick sign-in

- **Whitespace:** page padding, card padding, table rows, form gaps, buttons and the kiosk screens are all tighter. Table rows default to 10 per page.
- **One toolbar pattern for every list:** title on the left, then search, filters and actions on the same row. The "Edit list" button, the equipment type filter and Refresh no longer sit on rows of their own (`ToolbarPortal`, `findToolbarHost`). Every list uses the label "Edit list" and the placeholder names what is being searched.
- **Forms:** panel titles use one font everywhere, forms are as wide as the tables below them, and short forms (school choices) put their fields and the button on one row.
- **Sidebar:** the account name no longer runs under the sign-out button, labels truncate cleanly, and the sidebar can be resized by dragging its right edge (arrow keys work, double-click resets). The width is remembered per browser.
- **Welcome page:** the second line of each headline matches the first (no lighter weight or colour). "Choose your role to continue" is a plain hint, not a button, because the whole page is clickable.
- **Staff sign-in:** Select your role now opens the sign-in for that role. Administrators can sign in with a password, a personal QR code, or email + a 6-digit PIN. Teachers can use a password or QR. Each person creates their QR (and the administrator's PIN) under My account. Apply `0014_staff_quick_sign_in.sql`. Only hashes are stored. The return-approval QR and PIN used at the kiosk are unchanged and separate.

## October 23 kiosk feedback update (local only)

The six requirements from the Comlab document are mapped in [docs/kiosk-feedback.md](docs/kiosk-feedback.md).
Apply `supabase/migrations/0005_kiosk_feedback.sql` **after** `production-hardening.sql` to a local database before running the updated kiosk routes. This adds timing columns and atomic borrowing/return timing wrappers. No remote migration or deployment was performed.

Student QR autofill now includes saved contact details for an active random registration QR. Predictable student numbers still cannot retrieve a profile. The public device list exposes status and estimated return dates without borrower information. Administrators can open **Transaction times** in the sidebar.

## DiNUMERO local update

The October 2026 requirements are implemented in this working copy. No cloud deployment or database migration was performed.

- After the existing schema upgrades, review and apply `supabase/migrations/0003_dinumero.sql` to a disposable local database first. It adds QR registration provenance, atomic student registration and bulk updates, deletion cascades, staff sign-in code hashes, staff assignment updates, and retention maintenance.
- Review the migration's legacy student backfill before applying it to an existing installation. Historical records do not reliably distinguish every manual entry from a generated QR registration.
- Apply `supabase/migrations/0006_dinumero_schedule.sql` where `pg_cron` is installed. It runs maintenance daily at midnight Philippine time. May deactivation runs once per student per year; editing grade or section and saving reactivates the student.
- Subject removal retires a subject from active selectors and preserves attendance history. Staff permissions use the existing Admin and Teacher roles.
- Staff sign-in QR codes are separate from return approval codes. New codes are shown once for download; replacing a code or changing permissions revokes the old sign-in code. Email/password login remains available.
- Libre Baskerville headings are self-hosted in `public/fonts` with the font license. Batch and Device number labels use the existing `model` and `manufacturer_serial` columns for compatibility.
- Run `node --test tests/dinumero.test.cjs`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` for local validation. End-to-end database, scheduler, camera, and authentication checks remain necessary before deployment.

The local Word checklist is saved one directory above this project as `DiNUMERO Implementation Checklist.docx`.

QR code based attendance log and electronics borrowing system for ComLab 3.

## Structure

- `app/` contains the Next.js route and global styles.
- `lib/types.ts` contains shared domain types.
- `lib/mock-data.ts` contains temporary demo records only.
- `components/` is reserved for reusable dashboard, scanner, and form components as screens grow.

## Getting Started

Install dependencies and start the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Database upgrade

Existing Supabase projects must run `supabase/migrations/0002_priority_fixes.sql` once in the Supabase SQL Editor before this version is deployed. The migration adds normalized student/contact fields, official subjects, teacher assignments, duplicate-attendance protection, equipment identifiers, borrowing due dates, and assignment-scoped access policies without deleting existing records.

## Security boundary

The current dashboard is a frontend prototype. The role switcher changes the demo view only; it is not authentication and must not be used to protect data.

Before production use:

1. Add Supabase Auth and require an authenticated session in protected server routes.
2. Store students, attendance, equipment, and borrowing records in Supabase, not browser state.
3. Enable Row Level Security. Admins can manage students, teachers can monitor attendance and borrowing, and students can read only their own profile and activity.
4. Generate QR payloads from an opaque student identifier. Do not place private student information in the QR code.
5. Validate and authorize every create, update, scan, return, and export request on the server. Never trust a client-supplied role or student ID.
6. Keep `.env.local` out of source control and provide only public, non-secret client configuration to the browser.

The application adds baseline security response headers in `next.config.ts`. Authentication and database authorization are still required for a secure deployment.

Admins can create Admin or Teacher login accounts at `/admin/users`. Add `SUPABASE_SERVICE_ROLE_KEY` to `.env.local` for this server-only operation. Students do not receive login accounts; they are stored in `public.students` and identified by their QR student number.

Admins and Teachers can add student records. If the schema was already run, add the Teacher permission in Supabase SQL Editor:

```sql
create policy "Teachers add students"
on public.students for insert to authenticated
with check (public.current_user_role() = 'Teacher');
```

Fonts are local: bundled Libre Baskerville headings and system sans-serif/monospace stacks. Builds and page styles do not fetch Google Fonts.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

Production security review 12 October 2026

The current local version requires supabase/migrations/0004_production_hardening.sql AFTER the previous migrations. Do not deploy the new application first: public endpoints fail closed with HTTP 503 until the shared request-limit function is present. No new migration has been applied remotely by this agent.

Set APP_ORIGIN to the exact HTTPS origin used by the browser (no trailing slash). RATE_LIMIT_IP_HEADER is optional: set it only to a header your ingress overwrites with the verified client IP. If unset, clients share conservative minute-based limits. Configure ingress body-size limits and request timeouts as well. Never expose the Supabase service-role key in NEXT_PUBLIC variables.

Behavior changes: manual entry no longer looks up personal data using predictable student numbers; QR autofill originally omitted contact details; the October 23 update restores them only for an active random registration QR. Public attendance records no longer falsely attribute the event to an arbitrary staff member. Borrow and return operations are transactional. Staff cannot directly alter borrowing or attendance tables via authenticated REST writes. Retention preserves unresolved loans, and deleting an outstanding loan puts the device into Maintenance for inspection.

Checks: node --test tests/*.test.cjs; node tests/database-security.cjs; npm run lint; npm run build; npm audit --omit=dev. The database tests create an isolated in-memory PostgreSQL environment with PGlite and never connect to Supabase.

Release gates: obtain and review the complete output of supabase/checks/verify-migrations.sql; confirm migration preflight finds no duplicate outstanding loans; verify staff login, QR login and revocation, teacher scope, camera permissions, CRUD flows and scheduler history in staging; use HTTPS and protected backups. Public manual entry is self-reported attendance, not proof of identity. Restrict kiosk access at the network layer if verified physical presence is required. Private staff QR codes are reusable credentials and must be protected accordingly.
