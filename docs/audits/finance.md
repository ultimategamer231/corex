# Audit of Corex Finance, release 1 (blocks F1 to F8)

Date: 30 December 2026. Scope: the new accounting system up to release 1: the books, moving over from the old Finance, everyday money, invoices, bills, sales tax, reports, payroll, private links, emails, totals from other systems, and the public demo. It was checked like somebody who wants to steal from the business or hide something. Only critical or important items are listed.

## Result

No critical defects. No way was found to change or delete an entry in the books, and nobody without an account can read anything but the one document of a private link. Three weak points and one fault were found and fixed. Each has a test that tries it past the app (`packages/db/test/finance-audit.db.test.ts`) or in the browser (`e2e/finance/reports.spec.ts`, `e2e/finance-start/start.spec.ts`).

## Fixed during this audit

1. **Staff could read what was in a bank account on its first day** (important). The pages never showed it, but somebody of the staff who asked the database directly got the opening balance of every cash box and bank. They get only the names now, which they need to choose from (`packages/db/finance/migrations/0014_audit.sql`). This was already so in the Finance that is online today.
2. **An Admin could make themselves an Owner** (important). Some rules are for the Owner alone: where customers pay, who needs a second person, which devices may keep the books. An Admin could create an Owner account, or change their own role, and then switch those rules off. Now only an Owner can make, change or stop an Owner. The other Corex products let an Admin do this too; the owner of Corex decides whether to change them (FINANCE-93).
3. **A wrong exchange rate was saved without a question** (important, money). The plan promised "Are you sure?" for a rate far from the last one, and it was not built. A rate typed the wrong way round (0.0052 instead of 192) would have booked a payment at a wrong value. Every form with a rate asks now when it is more than a fifth away from the latest one.
4. **An error on the first day** (a fault, no security). In a new system whose owner had not answered the first questions, some pages could show an error instead of leading there. All 44 pages are tried now.

## What was tried, and held

- **Changing last year's figures.** No role can change or delete an entry, not even with the key of the server. A mistake is corrected with a new entry that names the old one, the person and the reason. The number and the time of saving show when something was really written down.
- **Taking back a payment and keeping the cash.** Staff cannot cancel an entry, not their own either. When the accountant cancels one, both entries stay in the journal and the activity log says who and why.
- **Another bank account for customers to pay to.** New payment details count only after a second person confirmed them. An invoice that was sent keeps the details it had.
- **A bill paid twice.** The same number of the same supplier is refused. A payment can never be more than what is open, also with ten people at the same moment, and the same form sent twice counts once.
- **A phone with a wrong date.** A day more than a year ahead is refused, and work that a device kept waits for a person when its clock was wrong.
- **Guessing a private link.** The secret has 256 bits, the database keeps only its fingerprint, the link ends after the days the client chose, and it can be closed. It shows one document. The page is not in search engines.
- **A formula hidden in an uploaded file or a name.** Files are limited in size and rows, only values are read, and every text in an Excel file we make is written as text.
- **Staff reading salaries.** The tables of payroll answer Staff with nothing, as do every report, search and export.
- **A stranger with an account of another business** gets nothing from any table or list. Without signing in, not one table or function answers.
- **Every page, button and download** checks the role again on the server. Every function that can change something checks it in the database.
- **Totals from another system** need their key. A message that does not add up is refused, the same day counts once, and a correction stays visible.
- **The daily job** needs its key too. Called twice, it makes and sends nothing twice.
- **The demo** sends no emails, keeps no photo and no personal data of a visitor, and its sample records cannot be changed.

## Known limits

- **A month cannot be closed yet.** Closing comes with release 2 (block F10). Until then the office can write something down for an earlier month. It is never hidden: the entry has its real time of saving, and a tax return that was handed in keeps its figures and shows the difference.
- **An accountant can still choose a wrong exchange rate on purpose** by ticking the question. The rate stands on the document and in the journal.
- **A cash sale that nobody writes down** is invisible to every system. Counting the cash box shows it when something is missing.
- **A changed bank account of an employee or supplier** is in the activity log, but no second person has to confirm it yet. That comes with paying in release 3 (block F14). Corex pays nobody until then.
- **Income tax tables** are not there yet. Payroll keeps back fixed amounts and percentages, as before.
- **One outside package has a new notice** (`minimatch`, moderate, 30 December 2026). It is used only while the apps are built, never with anything a visitor sends. It concerns all products and is left to the next general update.
