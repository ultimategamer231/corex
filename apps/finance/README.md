# Financial Management (`apps/finance`)

Next.js app for the Corex Financial Management system (SPEC.md 9): accounts and balances, income, expenses and transfers with receipt photos, quotes, sales invoices with payments, receipts and reminders, bills of suppliers, what repeats, payroll (employees, pay components, monthly runs, payslip PDFs), cash-basis reports with PDF and Excel export, settings and users. Roles: Owner/Admin, Accountant, Staff (Staff record entries and see only their own).

## Run

```bash
pnpm db:local:start
pnpm db:fixture --schema dev_finance --product finance   # sample business, one sign-in per role
node scripts/school-env.mjs --app finance --schema dev_finance
pnpm --filter @corex/finance dev                         # http://localhost:3003
```

Sign in as `owner@dev-finance.corex.test`, `accountant@…`, `staff@…` or `auditor@…` with `Test@2026pass`.

## Test

```bash
pnpm --filter @corex/finance lint
pnpm --filter @corex/finance typecheck
pnpm --filter @corex/finance test
pnpm --filter @corex/finance build
pnpm test:e2e --project=finance                          # from the repo root, after a build
```

## Packages

Basic, Business or NGO, set by Corex: `pnpm finance:package --schema <name> --set basic --devices 3 --project <label>`. Without `--set` it shows what the client has. A new or older client has Business. Nothing is deleted when a package gets smaller.

- `lib/parts.ts` says which part is on, `require_feature(id)` closes it in the database. A new part goes into `feature_list()`, `words/package.ts` and `lib/parts.ts`.
- An auditor (outside accountant) reads until a last day. Pages for them ask for `READERS`; a link to a form is a `WriteLink`, buttons go inside `Writes`, and `ActionForm` shows them nothing.

## Paying

- `lib/paying.ts` reads payment runs and payment details, `app/(app)/paying` has the pages, `packages/db/finance/migrations/0020_paying.sql` the rules (FIN-47 to 50).
- `lib/pay/file.ts` makes the file for the bank from the columns in Settings; `lib/pay/company.ts` is the connection point for a payment company. Only a pretend one exists: `PAY_PRETEND_URL`, an address on the same computer, is for the browser tests and is ignored anywhere else.

## Payroll

- `packages/db/finance/migrations/0021_payroll.sql` has the rules (FIN-51, 97, 98): it works out payslips, books them when they are approved and keeps what is owed. `lib/pay-rules.ts` reads taxes, rates and debts, `lib/payroll.ts` payrolls and payslips.
- A tax or percentage is a row in `pay_rules` with a rate for each time. The figures offered for a country are in `content/countries.ts`, the only place in the code with a rate. A new country needs its sources and the day it was looked up.
- Pages that show one person ask `requirePayroll({ single: true })`: an auditor sees them only when the Owner allows it.

## Control

- `packages/db/finance/migrations/0022_control.sql` has the rules: large expenses (FIN-52), the forecast (FIN-58), tax kept back from suppliers (FIN-99), costs over months (FIN-100) and budgets (FIN-101).
- Every form that sends money out goes through `lib/spend.ts`, so it is either booked or waits at `/transactions/waiting`. A trigger on the money itself refuses every other way around the limit.
- `run_spreads` counts the new month of a spread cost: from the daily job, and when the office opens Home, Month end or Costs over time.
- The forecast is worked out in the database (`cash_forecast`, `forecast_items`); a new kind of open amount is added there once.

## Projects, branches and hours

- `packages/db/finance/migrations/0023_projects.sql` has the rules: labels on lines (FIN-53, FIN-102), pay by place (FIN-103), hours (FIN-57, FIN-104).
- The label is on the lines of a document and on the lines of the ledger. `lib/labels.ts` loads the choices, `components/labels` holds the fields and the card on a document. A new form that books income or cost uses them.
- `lib/report/places.ts` makes both reports with the profit and loss of `lib/reports.ts`, from the figures of `profit_by_place`.
- `lib/hours-access.ts` says whose hours somebody may see and write. A person is linked to an employee with `employees.user_id`, by the Owner only.

## Stock and purchase orders

- `packages/db/finance/migrations/0024_stock.sql` has the rules: average cost and its corrections (FIN-54), orders and deliveries (FIN-105), freight (FIN-106), counts (FIN-107), what was there before and what left without an invoice (FIN-108).
- Every change of a quantity is a row in `stock_moves`; `stock_now` and the ledger follow from it. `stock_check` compares both, the daily job calls it and answers 500 when they differ.
- Staff with the right `stock` get their figures from functions without costs (`lib/stock-access.ts`). The tables with costs are for those who read the books.
- `lib/stock.ts` loads lists and pages, `lib/orders.ts` orders and their PDF, `lib/report/stock.ts` the report.

## What the business owns, and loans

- `packages/db/finance/migrations/0025_things.sql` has the rules: value lost each month (FIN-55), the list is the books (FIN-109), sold or gone (FIN-110), loans and their payments (FIN-56).
- `run_months()` books what comes with a new month: parts of a cost and lost value. The app asks for it when the office opens its pages (`countMonths` in `lib/costs.ts`), and the daily job once a day.
- A loan payment goes through `spend` like all money out, so the limit for large expenses counts. The plan in the form comes from `try_loan`, the same function that makes the real one.
- `lib/report/things.ts` has both reports. What stands in the books and on neither list has its own line there.

## Grants and shared costs

- `packages/db/finance/migrations/0027_grants.sql` has the rules: money with a purpose (FIN-59), the donor report (FIN-60), shared costs (FIN-61), when a grant counts as income (FIN-111), its own account (FIN-112) and costs that move (FIN-113).
- A grant hangs on projects. The ledger keeps every entry equal for each grant; what a grant pays from the common money stands on "Between grants and own money". Nobody chooses it, `post_entry` adds the lines.
- `purpose_kept` looks at every entry that takes money away, when the transaction ends. The forms show `components/money/purpose-field.tsx` when it refuses.
- `lib/grants.ts` loads grants and keys, `lib/grant-report.ts` the report for the donor with its PDF and Excel, `lib/report/grants.ts` the report of all grants.
- An NGO sees other names for reports: `ngo`, `ngoNames` and `ngoHints` in `words/reports.ts`, chosen with `reportName(kind, businessKind)`.
- In the demo a visitor sees all this after choosing NGO under Settings, Your package (`lib/demo.ts`).

## Deploy (Vercel)

Each client instance and each demo is its own Vercel project created from this monorepo:

- Root Directory: `apps/finance`
- Framework preset: Next.js (install and build commands are detected; pnpm runs from the repo root)
- Environment variables: see `.env.example`
- Emails and reminders need `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` and `CRON_SECRET`; `vercel.json` calls `/api/daily` once a day. Without them invoices are sent with a private link.
- `vercel.json` skips builds when nothing in this app or its packages changed (`turbo-ignore`).
