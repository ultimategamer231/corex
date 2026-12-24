# Hospital & Clinic Management (`apps/clinic`)

Next.js app for Corex Hospital & Clinic Management (SPEC.md 8, `docs/clinic-plan.md`): patients, appointments, walk-in queue, visits with vitals and signed clinical notes, bills, payments and receipts, reports with PDF and Excel export. Roles: Admin, Doctor (stored as `clinician`), Nurse, Receptionist, Lab, Pharmacist, Cashier. Optional features are in the table `features`: Corex adds what a client bought with `pnpm clinic:features`, the Admin switches it on and off in Settings. Sessions end after 4 hours.

## Run

```bash
pnpm db:local:start
pnpm db:fixture --schema dev_clinic --product clinic      # sample clinic, password Test@2026pass
node scripts/school-env.mjs --app clinic --schema dev_clinic   # writes .env.local
pnpm --filter @corex/clinic dev                         # http://localhost:3002
```

## Test

```bash
pnpm --filter @corex/clinic lint
pnpm --filter @corex/clinic typecheck
pnpm --filter @corex/clinic test
pnpm --filter @corex/clinic build
pnpm test:e2e --project=clinic                          # from the repo root, after a build
```

## Online booking

Patients book at `/book` without a sign-in. The page opens when the client bought Online booking and the Admin set the hours, the doctors and the services in Settings, Online booking, where the link and a QR code to print are too. Every database call of these pages goes through service-role functions with a limit on tries; the answers never say whether a number or a name is known (CLN-11). A booking opens again only on the phone it was made with (a secret in a cookie, stored as a hash).

## Wards and beds

The Admin sets up wards, beds and the price of a night in Settings, Wards and beds (a night is a price list entry of the kind "Night in a ward"). Nights are added when the board or Billing opens (`refresh_nights`), unique for each stay and date, so no timer is needed (CLN-24). The reason for a stay is in `admission_details`, which only doctors and nurses can read (CLN-01).

The care of a patient in a bed (migration `0010_ward_care`) is on the page of the stay, `/wards/<id>`, in three tabs for doctors and nurses: Care, Going home and The bed. Everybody else gets the bed only.

- **Medicines:** `medicine_times` holds the hours a person chose, `medicine_chart()` works out the doses, and `medicine_doses` holds the ticks. A tick is never changed; a correction is a new row (CLN-22). The page makes the id of a tick, so a second press is the same tick.
- **What is due** (`ward_due()`): doses, vital signs, a hand-over nobody has read, medicines without hours. The board shows it as "Next to do".
- **Papers:** `/wards/<id>/summary` (the signed summary with the medicines for home) and `/wards/<id>/against-advice` (a form to sign by hand), from `packages/pdf/src/stay-papers.tsx`.

## Pharmacy

Migration `0011_pharmacy`, screens under `/pharmacy`, rules CLN-26 to CLN-28. The feature `pharmacy` switches it on; the role is `pharmacist`.

- **Stock** is one number for each batch (`medicine_batches.units_left`) and always the sum of its rows in `stock_moves`. Only the database functions change it: a delivery, a medicine given out or taken back, a count. The batch that ends first goes first, and one past its date never goes out.
- **The counter** (`pharmacy_list()`): the Pharmacist prepares a prescription, which makes a charge without the name of the medicine; the cashier takes the money; then it is given out. Emergencies and patients in a bed get it before paying (`gives_before_paying()`).
- **The wards** (`bring_to_ward()`): what is brought is on the bill of the stay.
- **The Admin** has the prices, the stock and every change (`/pharmacy/stock`, `/pharmacy/changes`), and no names of patients.

## Dashboards, reports and staff activity

Migration `0012_reports`. The start page depends on the role (`components/home`): the Admin by day, week or month, the Lab and the Pharmacist their own work, everybody else the desk. "Needs you" (`lib/needs.tsx`) lists what waits for that person.

- **Reports** (`lib/reports.ts`): each names the roles and the feature it needs; page and download check the same list. The Admin has all of them, the Cashier the money, the Lab and the Pharmacist their own.
- **Staff activity** (`/activity`, Admin only) reads the audit log through `activity_log()`. What is medical is left out by `audit_row_visible()`, and so are stock changes, because their time would tell who got which medicine.
- **What was billed** (`billed_by_kind()`) follows the bills, not the payments: one payment can pay for a test and a bed together. US and Liberian dollars are never added (CLN-29).

## Text messages (SMS), optional

Without SMS, reception sends reminders from Appointments, Reminders through WhatsApp. To connect a client's SMS account, set `APP_URL`, `CRON_SECRET`, `SMS_PROVIDER` and the values of the provider (see `.env.example`; the same as in [Corex Loyalty](../loyalty/README.md)) on the client's Vercel project and redeploy, and add `sms_messages` with `pnpm clinic:features`. Vercel calls `/api/texts` at 09:20 UTC and it reminds the patients of the next day. The public demo never sends anything.

## Deploy (Vercel)

Each client instance and each demo is its own Vercel project created from this monorepo:

- Root Directory: `apps/clinic`
- Framework preset: Next.js (install and build commands are detected; pnpm runs from the repo root)
- Environment variables: see `.env.example`
- `vercel.json` skips builds when nothing in this app or its packages changed (`turbo-ignore`).
