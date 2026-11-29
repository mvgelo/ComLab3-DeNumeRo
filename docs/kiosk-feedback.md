# Comlab request mapping - October 23, 2026

Source: https://docs.google.com/document/d/1wgScoBdDQmUXLiOzHP4MS4zt2keYbVilsw5d_054v8w/edit?tab=t.0

Implementation and automated database tests were completed locally. The project owner subsequently applied the timing migration to Supabase Cloud; read-only checks confirmed the new timing columns and public availability/search responses. No remote database migration was executed by the agent. The existing application's Supabase architecture is retained; this change does not convert it into an offline database application.

| Request | Implementation | Files |
| --- | --- | --- |
| Attendance popup includes name, date, time | API returns the saved record's timestamp and verified name; popup formats time in Asia/Manila | app/api/kiosk/attendance/route.ts, app/user/page.tsx |
| Invalid/inactive/deleted student QR popup | Modal notice with administrator/student volunteer guidance; active registration is still required for QR use | app/components/KioskNotice.tsx, app/api/student/route.ts, lib/kiosk-student.ts |
| Registration contacts appear when borrowing | Registration already persists all three contact fields; active QR lookup now returns them; form autofills phone, email, Facebook | app/api/admin/students/route.ts, app/api/student/route.ts, app/user/page.tsx |
| Public device availability | Responsive device cards on Attendance and Borrow; six per page, status filters, and search across asset code, name, type, and batch; no borrower details | app/components/DeviceAvailability.tsx, app/api/equipment/route.ts |
| Temporary transaction timing | First nonempty input or QR starts timing; successful transactions save a duration; admin sidebar opens separate Attendance, Borrowing, Returning lists | lib/transaction-timing.ts, app/admin/transaction-times/page.tsx, supabase/kiosk-feedback-migration.sql |
| Consistent student QR format | One shared preview and PNG renderer for registration and directory; name, grade/section/strand, LRN, branding; payload remains STUDENT:UUID | app/components/StudentQrCard.tsx, app/admin/RegisterModal.tsx, app/admin/students/page.tsx |

## Measurement definition

Timing measures the user interaction interval from first typed/pasted input or scanned QR to the successful submission attempt. It includes corrections and failed attempts in the same form, but excludes request/response network latency and server processing after submission. Only successful transactions store samples. Switching service, reloading, or completing a transaction resets timing. Opening a scanner or changing a dropdown alone does not start timing. Historical transactions remain unmeasured, not zero. Durations over 24 hours or malformed durations are omitted. Measurements are client-reported research data, not tamper-proof audit evidence.

Timing is stored on existing attendance/borrowing rows and follows their existing deletion/retention behavior. No separate analytics provider or scheduled job was added. To end data gathering, remove the durationMs assignment in the kiosk submission code; existing samples remain readable.

## Local database setup

Apply the migrations in this order to a local test database: 0001_schema.sql, 0002_priority_fixes.sql, 0003_dinumero.sql, production-hardening.sql, kiosk-feedback-migration.sql. The new migration is repeatable. It must be present before using the updated attendance, borrowing, and returning endpoints. Do not point local verification at a remote database.

`node tests/database-security.cjs` creates an isolated in-memory PostgreSQL database and exercises migrations, contact persistence, atomic timing, rollback, and permissions without connecting to Supabase.

## Acceptance checks

- Record attendance and compare popup name/time to the inserted record (PHT).
- Scan an active student QR in Borrow and confirm saved phone/email/Facebook appear.
- Scan inactive/deleted QRs and confirm the modal, no profile/contact disclosure, and no transaction creation from the invalid QR.
- Open device availability; confirm available/borrowed/maintenance statuses and due dates, without any borrower identity or contacts.
- Type or scan, wait, submit each of the three services, then inspect the corresponding admin timing list.
- Try a failed submission and retry; switch services and confirm a fresh timer.
- Download a newly registered student's QR and later download the same student in the directory; both use the same shared card layout and payload.
- Test camera scanning and downloaded/printed QR readability on the intended devices. These hardware checks are not covered by local automated tests.

## Verification completed

- 20 Node unit/API checks passed.
- 22 isolated PGlite database checks passed, including registration contact persistence and borrowing/return rollback when timing is invalid.
- TypeScript, ESLint, and the production build passed.
- Removed build-time and CSS Google Fonts requests; local Libre Baskerville and system font stacks allow an offline build.
- Read-only checks against the configured cloud database confirmed timing columns, availability, and search filters. Live authentication, camera, printed QR, and visual browser acceptance checks remain to be performed.
