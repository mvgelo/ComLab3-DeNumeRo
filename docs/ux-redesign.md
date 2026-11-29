# UX redesign — what is implemented

Wireframes: https://www.figma.com/design/xj4xiwGYllMXRaL1MzNdpv (Overview, Kiosk, Staff pages).

## Student kiosk (`/user`)
Step flow: scan ID once → choose (attendance / borrow / return) → confirm → success screen that resets itself after 6 s.
- `app/user/useKiosk.ts` state + API calls, `screens.tsx` screens, `devices.tsx` availability + live classes, `app/styles/kiosk.css`.
- Attendance uses the **live class session** for the student's grade/section (auto-selected when only one matches). Late is marked by the server. If no session is open, the old subject picker is the fallback.
- Return can be approved with the administrator's **6-digit PIN** or the approval QR.
- No-QR path, teacher/parent visitor path, "ID not found" screen.

## Staff
- **Class sessions** (`/admin/sessions`): teachers start a class from their assignments, watch attendance fill in (auto-refresh every 10 s), see who has not scanned in, export CSV, end the class. Admins can start any subject/grade/section.
- **Today** (`/admin/today`, admin landing after login): attendance today, active loans, overdue returns, devices available, live classes, setup checklist. Teachers are sent to Class sessions.
- **Approval PIN** (`/admin/approval-pin`): each administrator sets a 6-digit PIN (salted scrypt hash). PIN attempts share a global limit of 20 per minute; the QR still works if it is exhausted.
- Sidebar regrouped: Today / Records / People / Setup. Overdue loans are highlighted in Active borrowings.

## Database
`supabase/migrations/0007_class_sessions.sql` adds `class_sessions`, `attendance_logs.session_id` and `profiles.approval_pin_hash`. Run it after 0001–0005.

## API
- `GET /api/kiosk/sessions` (public, rate limited) — open classes.
- `GET/POST/PATCH /api/admin/sessions` — staff only.
- `GET/POST /api/admin/approval-pin` — admin only.
- `POST /api/kiosk/attendance` accepts `sessionId`; `POST /api/kiosk/return` accepts `approvalPin`.

## Not built
- A weekly **class schedule** and global timing rules. Teachers open classes manually and choose Late-after per class instead.
- Teachers approving returns: the existing database function only accepts administrators, so PIN approval is admin-only.
- Records tabs/filters/pagination and the People bulk-QR table from the wireframes.
