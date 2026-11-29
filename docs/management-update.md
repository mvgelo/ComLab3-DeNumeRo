# Student, equipment, and administration update

This release includes the prior UI refresh and workflow fixes. It supersedes older notes that restricted attendance to active classes.

## Install

Keep your existing environment settings. This source archive contains no live credentials, and its migrations have not been applied to your live database.

- If the database already includes 0008, apply `0009_school_management.sql`, then `0010_student_retention_schedule.sql` in Supabase SQL Editor.
- If the database only includes 0001–0007, apply 0008 first.
- For a fresh installation, apply 0001–0005 and 0007–0010 in numeric order. 0006 is the old optional scheduler; 0010 creates or updates the same named job.
- Migration 0010 requires `pg_cron`. Confirm one active `dinumero-daily-maintenance` job with schedule `0 16 * * *` using `supabase/checks/verify-migrations.sql`. This is midnight in the Philippines. If the scheduler is not installed successfully, automatic deletion will not run.
- Run `npm ci`, then `npm run dev` locally or `npm run build` for deployment.

## Student accounts and manual entry

Names reject numbers. LRNs are exactly 12 digits, including leading zeroes. Section is required for every grade; strand is required for Grades 11 and 12. Registration highlights each invalid field with its own explanation. Facebook is an HTTPS Facebook profile link, not a display name.

Administrators can edit names and LRNs in the Registered students list, alongside academic details and status. Existing student QR identifiers stay valid when names or LRNs change; print a fresh card to update the displayed text.

Manual kiosk entry requires an existing registered account. LRN, name, grade, section, and strand must all match after case and whitespace normalization. It no longer creates an account or overwrites an account's academic details. Inactive student QR codes still require administrator verification; the manual matching flow remains available.

Student accounts are permanently deleted at the first daily maintenance run after their original creation date reaches three years. Editing or reactivating an account does not reset this date. Related attendance and borrowing records are removed by the existing database relationships. If an account still has an outstanding device, the device moves to Maintenance for physical reconciliation instead of being marked Available.

## School choices and staff

Use School choices to add or remove strands and grade-specific sections. Removal hides a choice from new selections; existing records remain intact. Adding the same choice again restores it. Each grade has its own section list, so identical section names in different grades are separate choices.

Teaching assignments support any number of selected sections and additional subject/grade groups. Staff, subjects, and inventory now use Edit list / Save changes / Cancel controls. Save operations are atomic: one invalid row prevents the entire submitted batch from being saved. Existing permissions still prevent changing your own staff permissions or modifying another teacher's assigned records.

## Equipment and QR labels

Registration offers Laptop, Tablet, Calculator, and Other. Batch examples change with type: CL1, TAB1, CLC1, and DEV1. Device numbers are two digits from 01 to 99. Asset codes are derived in both the API and database as `BATCH-NUMBER`, such as `CL1-01`; there is no separate asset-code textbox. Generated and reprinted QR codes use the actual saved asset code and are centered.

Existing equipment is not automatically renamed. Before editing a legacy device, give it a valid batch and two-digit device number. Changing either changes its asset code, so replace its physical QR label. Existing Headset/Desktop records remain visible in inventory; they are no longer registration choices.

Available-now cards have a type filter, search, and paging to reach every matching device. Text fields uppercase descriptive text while typing; emails, URLs, passwords, search queries, and secrets retain their normal behavior. PIN controls include Show/Hide.

## Attendance, history, and dates

Students may submit attendance for active, scheduled, and ended/inactive sessions belonging to their own grade and section. The recorded timestamp is the actual submission time. Present/Late is determined from the selected session's start time, and existing duplicate-attendance protection still applies.

Class sessions include a searchable history with date filters and an attendance viewer. Administrators can delete ended or expired sessions. Their attendance logs remain in Records with the session link cleared; deleted sessions cannot receive new attendance.

Transaction times have search, date filters, and Delete. Delete clears only that measured duration, keeping the underlying attendance or borrowing record.

Search uses case-insensitive words consistently. Date ranges are inclusive and interpreted in Philippine time. Students/staff/subjects/inventory filter by creation date; attendance by scan date; active loans by borrowing date; approved returns by return date; history by class start date; timings by transaction date.

## Verification

- 42 automated unit/API checks passed.
- 48 isolated PostgreSQL checks passed: 22 security, 12 previous-workflow, and 14 current-management checks. They cover validation, atomic rollback, admin access, retired choices, asset codes, more than two teacher sections, inactive attendance, timing/history deletion, and three-year retention.
- Desktop and 390-pixel mobile browser checks used disposable local fixtures: field highlights, grade-specific options, list editing, QR identity and centering, four-section assignments, dropdown removal, PIN visibility, manual mismatches, inactive-class submission, device filtering/paging, dates, and history/timing deletion.
- The test-only preview was removed before packaging. Physical camera scanning and the live Supabase deployment were not exercised. `pg_cron` scheduling must be verified on the actual database after applying 0010.

See the accompanying update instructions for final production-build results.
