# Audit of the School demo upgrade (blocks S1 to S9)

Date: 23 December 2026. Scope: everything on the branch that is not on `main` (about 245 files): how a demo is opened, the new roles and rules, payments that wait for a check, admissions, families, reports, the activity history, and the parts shared with Clinic and Finance. Only critical or important items are listed.

## Result

No critical defects. Two important defects were found and fixed. Nothing needs the owner before the merge.

Checks after the fixes, all passing:

- `pnpm check`: format, lint, types, unit tests and all builds.
- 354 database tests. The first run stopped on two tests that were out of date (the new sample activity, and a percentage taken for money). They were made exact and pass.
- Browser tests of every app and demo, with accessibility, overflow and touch-target checks.

## Fixed during this audit

1. **Report cards and ID cards stayed on the device** (important, SPEC.md 10.2). The app promises never to keep PDFs, but it recognised them by addresses ending in `/pdf` or `/export`. Report cards, transcripts and grade reports (already on `main`) and the new ID cards have other addresses, so a copy stayed for up to a day, or until sign-out. On a shared computer another person could have opened it.
   - School, Clinic and Finance now look at the answer itself: a PDF, spreadsheet or download is shown but never kept, whatever its address (`packages/core/src/offline/worker.ts`).
   - `e2e/school-hs-demo/device.spec.ts` reads the device's storage. It failed before the fix and passes after it.
   - The same gap was looked for in the other apps: Clinic and Finance have no such address today.
2. **A child could be lost during admission** (important, wrong records). A student gets the number of the admission form. Going back in the browser to the first step of a finished admission and typing a brother or sister ended on the first child's page, with the message that the student was admitted, but the second child was never saved. The form now says that the admission is finished and asks to start a new one (tested).

## What was checked, and held

- **Who may do what.** A script acted as each of the seven roles on every table: read, change and delete, all undone. The result equals the role table in the plan. Only the assigned teacher changes a draft grade; only the Finance Admin changes fees; the Registrar sees no balance; families see their own children only.
- **The database's own doors.** Nothing can be run without signing in. Every table has row-level security, every view follows the reader's own access, and every function with extra rights checks who is asking.
- **Payments.** The check cannot be skipped by calling the payment function directly. A reference counts once however it is typed, and confirmations at the same moment give one receipt.
- **Grades.** Nobody approves a subject they teach. Sending back and reopening need a reason. Families see published grades only.
- **Demo sign-in.** One click works only in demo mode, only for the published accounts, and never takes an address or password. The limit of 40 per address refuses when it cannot count. Signing out ends only that visitor's session; for real clients it still ends all of them.
- **Settings.** Saving the settings page keeps the school's rules. A rule is on only for the exact value `true`, and off for the College.
- **Typed text.** Searches cannot add to a query, redirects stay on the same site, and Excel files store text as text, so nothing typed becomes a formula.
- **Packages.** No package was added or changed.

## Known limits

- **The Admin holds the keys.** The Admin manages staff accounts and settings, so an Admin could give a colleague the Principal or Finance Admin role. This is recorded in the activity history, which nobody can change, but only the Admin can open it.
- **Weights of marking periods.** The Registrar and Admin set them up. The pages cannot change a weight, but someone with technical knowledge could through the database's interface, which would change published averages. It would be recorded. This was so before the upgrade; closing it changes grading rules, so it needs the owner's yes.
- **Packages.** `pnpm audit` lists six moderate advisories (`glob`, `minimatch`, `semver`), the same as on `main`. They are reached only by build tools that read our own files. Fixed the same day in the Loyalty audit ([loyalty.md](loyalty.md)).
- **Coverage.** The review read every new database file, every server action and download, and the shared sign-in code line by line. Page layout, sample data and texts were covered by tests, not line by line. The live projects at Supabase and Vercel were not part of it.
