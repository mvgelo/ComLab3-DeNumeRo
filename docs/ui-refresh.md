# Interface refresh

This update builds on the requested workflow fixes; migration 0008 is still required if it has not already been applied. No additional database migration is needed for these interface changes.

- Admin pages use natural page scrolling, readable spacing, consistent controls, and contextual actions. Add device appears with equipment; Add student stays with students.
- Desktop navigation remains on the left. At phone and tablet widths it becomes a labeled, expandable menu, with Escape support and a skip-to-content link.
- Student records show plain values and status chips until editing. Tables become labeled cards on phones.
- Registration groups related fields, preserves field-specific validation, and uses a native modal dialog for keyboard focus containment and Escape dismissal.
- Device and staff deletion use the same centered confirmation style as class sessions.
- Kiosk forms and device lists remain reachable on short screens. Borrowing and returning have clear device headings; welcome actions have consistent spacing.
- Login controls, password visibility labels, and autocomplete are improved. The welcome slideshow has a pause control and respects reduced-motion preferences.

## Validation

TypeScript and targeted ESLint checks passed. All 34 automated workflow/security tests and 34 isolated PostgreSQL checks passed.

Chrome previews used local fake records for protected pages. Reviewed the overview, students, registration, class sessions, inventory, attendance records, welcome/role selection, login, and kiosk borrowing/returning at desktop and phone widths. Confirmed centered class confirmation, registration validation and Escape dismissal, collapsible mobile navigation, and selection of CL3-14 from device page three. Borrowing and returning had no page-width overflow at the phone breakpoint.

Temporary fixtures, credentials, dependencies, and generated build output are excluded from the ZIP. The school's live database and physical camera were not used. The earlier full production-build limitation (Windows EPERM while generating the not-found page) remains; run a production build in the deployment environment before publishing.
