# Audit of Corex Finance

Release 3 first, then release 2 and release 1.

# Release 4 (block F21)

Date: 31 December 2026. Scope: grants, donors, money with a purpose, shared costs and the report for the donor. Only critical or important items are listed.

## Result

No critical defects. Two ways were found to use the money of a grant for something else without the Owner. Both were proved with a test first. The first is closed. The second cannot be refused, because the books have to be true, so it is shown in three places.

## Fixed during this audit

1. **Spent for the grant, and moved afterwards** (important, money). A cost for the grant was allowed. After that the accountant could choose "own money" for the same cost, and the money of the grant was gone without a word. The system now asks the same question there as for a new expense.
2. **Income that never came** (important, money). Somebody writes down a false donation, spends the money of a grant against it, and cancels the donation. Cancelling stays possible. The first page, the page of the grants and the checklist for closing the month now say how much is missing, and closing the month needs a written reason.
3. **An Admin saw buttons that only the Owner can use** (a fault, no security: the database refused). Giving money back, allowing another use and the rest of a grant now show only for the Owner. An Admin could decide about the rest of a grant, which only the Owner should do. That is closed too.

## What was tried, and held

- **Spending money with a purpose** as staff, accountant and Admin, in parts, by paying a bill, with a transfer from the own account of a grant, from a device without internet, and by two people at the same moment.
- **A report for the donor that is not the books.** Its figures are the ledger, at the rates that were agreed. A rate that a closed month used cannot be changed.
- **Changing how rent is divided for a day that has passed.** Refused when something was divided with it already.
- **Money back to a donor:** twice at the same moment, more than what is left, or by somebody who is not the Owner.
- **An entry by hand that is equal in total and not for one grant** is refused, also directly in the table.
- **Every role:** staff see nothing of grants. An outside accountant reads everything and changes nothing. A smaller package keeps what is there and takes nothing new.

## Known limits

- **When one person is paid by a grant, the report for the donor shows that salary** to everybody who reads the books. Most donors ask for it.
- **The system knows what money was meant for, not what was really bought.** A false description stays a false description. The photo of the receipt is what helps.
- **Whether a grant counts as income when it is spent** is a choice for each grant. An accountant has to confirm it for each NGO.

# Release 3 (blocks F14 to F19)

Date: 31 December 2026. Scope: paying suppliers and salaries, payroll, large expenses, tax kept back, budgets, projects, branches, hours, stock, orders, what the business owns, and loans. Only critical or important items are listed.

## Result

No critical defects. Three ways were found to spend much money without the second person, all with a false exchange rate or a transfer. Each was proved with a test first, then closed. One figure stood in the wrong part of a report, and one job was too slow for a busy shop. Both are fixed.

## Fixed during this audit

1. **A false rate that is saved first** (important, money). Money in another currency counts for the limit at the rates of the last 30 days, so a rate typed on the form could not make an expense look small. But an accountant could also change or remove the saved rate, or add a new one, and then spend ten times the limit alone. The database now remembers every rate that was ever saved. Only the Owner or an Admin can make a wrong one forgotten.
2. **A transfer that hides a cost** (important, money). A transfer of US$100 with a "fee" of US$5,000, or US$5,000 of which only L$100,000 arrived, waited for nobody. What a transfer costs now counts for the limit, also in parts on one day, and waits on the same page as other large expenses.
3. **Tax and salaries at a false rate** (important, money). They need no second person, because they settle a debt. From an account in another currency, a false rate could send away much more than the debt. That is refused now.
4. **Payments to different suppliers on one day were added up** (a fault, no security). Paying five small bills asked for a second person. Now only payments to the same supplier count together.
5. **The exchange difference of a loan stood under daily business in the cash flow** (a wrong place, the total was right). It stands with the loan now. The accountant's test year found it.
6. **A purchase that is written down very late** recounts every sale after it. With 3,000 later sales this took 14 seconds and would have been stopped by the server. Now 5,000 take less than 4 seconds (`packages/db/finance/migrations/0024_stock.sql`).
7. **Found while building, and fixed then:** a new version of the rule for invoice numbers had lost the check that a device holds the numbers. The full test run found it. After that, every function that replaces an older one was compared with the version before it.

## What was tried, and held

- **Swapped bank details of a supplier or an employee.** New details wait for a second person, who is not the one who wrote them. The old ones stay in use. Details that change after a payment run was approved get nothing: the run asks again.
- **The same bill paid twice:** in two runs at the same moment, in a run and by hand, or after a payment company was asked. One wins every time.
- **Approving your own work.** Whoever wrote any version of a run cannot approve it, with whatever role. An approval counts for exactly what was seen.
- **Splitting a large expense** in halves, over two people, or with two dates written down on one day. It counts as one.
- **Salaries read by staff or an outside accountant.** Employees, payslips, changes of pay and advances were asked for as every role, in every table and function. Nobody without the right gets one.
- **Hours:** nobody approves their own but the Owner. They are paid once and billed once, also when two people press at the same moment.
- **Goods:** the value of the stock is the same as in the ledger on every day, whatever order things are written down in. Staff who count never see what goods cost.
- **A van sold for less, and the rest kept.** The sale, the loss and the name stay in the books and in the history. There is no second person for it.
- **A loan that does not exist.** It needs money that arrived or an entry in the books, and each large payment needs a second person.
- **A closed month** refuses every new kind of entry. What changes the cost of an old sale counts today.
- **A formula in a name** does not run in the file for the bank or in an Excel file.
- **Every page and every download** asks for the role on the server. Each download of a list is written down.

## Known limits

- **Without a limit nobody is asked.** The Owner has to set one, under Settings, Large expenses.
- **Two people who work together against the business** can approve each other. The history shows both names.
- **Goods that are written off, a sale of equipment at a low price and a customer who is let off** need no second person. The reports and the history show them.
- **An accountant who is not linked to an employee** cannot be recognized when they approve their own hours.
- **A real payment company and the payment file of a real bank** were not tried. The tests use a pretended company and made-up files.
- **The figures for payroll and for tax kept back in Liberia** come from public sources. An accountant has to confirm them first.

# Release 2 (blocks F9 to F13)

Date: 30 December 2026. Scope: bank statements and cash counts, closing months and years, work without internet on allowed devices, the packages, the outside accountant and the history. Only critical or important items are listed.

## Result

No critical defects. Nobody found a way to change a closed month without a trace, to read the books on a device without its password, or to see salaries without the right. Two faults were found in the figures and files of a big business, and one gap in the history. All are fixed and have a test.

## Fixed during this audit

1. **Half a copy showed figures** (important, money). A device gets a big business in pieces. When the internet broke in the middle, its reports added up only the part that had arrived, and did not say so. Now it says how much is here and adds nothing up until the rest came (`e2e/finance/reading.spec.ts`).
2. **The history left things out** (important). Matching the bank, totals from a shop, private links, messages to customers, photos of receipts and tax settings were written down, but the page did not show them. A test now compares the page with every table that is written down (`packages/db/test/finance-packages.db.test.ts`).
3. **Big businesses were slow** (a fault, no security). The signs in the menu looked at every open invoice on every page. With 5,000 open invoices each page took about a second; now 0.1 to 0.2. A PDF of an account with 2,700 lines took a minute and would have failed online. It takes about 10 seconds now, and a list of more than 2,000 lines asks for Excel or a shorter period.

## What was tried, and held

- **Changing last year's figures.** A closed month refuses every entry, from every role and from a device. The one exception is a year-end entry the Owner approves, and it stands apart in the reports. Only the Owner opens it again, with the password, only the latest one, for three days. The figures from before are kept beside the new ones, and a nightly check finds a difference.
- **An old receipt from a phone** for a closed month waits for the office with its reason. It is not booked by itself, and not lost.
- **A phone with a wrong date.** What it wrote waits for a person. A clock that is turned back gives nobody more days with the books.
- **A stolen phone.** The copy is locked with a key that is not on the phone in readable form. Ten wrong tries remove it. The Owner closes the device, and it may not send any more.
- **The same invoice number twice.** Two offices and a device at the same moment never share a number.
- **A bank statement with a formula, a wrong form or too many lines** is read as text or refused. Bringing the same file in twice adds no line twice.
- **Hiding a difference.** Leaving out a line of the bank, or a cash count that is short, needs a reason and a name. A finished report stays.
- **The keys of a bank connection** are sealed on the server. No page, device, log or answer has them, and a demo cannot have a connection.
- **An outside accountant** was tried on every page, table and function: 60 kinds of pages without one form or button that changes something, and every changing function refuses. After the last day nothing opens, also with a page that is still open.
- **Single salaries.** Every table and list an outside accountant can read was searched for a name with a salary. There is none until the Owner shows them.
- **A part that was not bought** is closed in the database too, not only in the menu.

## Known limits

- **Somebody who may read the books can copy them.** Files are written down, screens and photos of them are not.
- **A PIN is short.** It is offered only to staff, whose copy has no reports. Everybody else needs a password, or the finger or face of the phone.
- **The history of a very busy year** can take a few seconds to open when somebody asks for all of it at once.
- **A real phone, a real bank file and a real bank connection** were not tried. The tests use a pretended fingerprint, made-up files and a pretended bank.
- **Bank details of a supplier or employee** still change without a second person. That comes with paying in release 3 (block F14). Corex pays nobody until then.

# Release 1 (blocks F1 to F8)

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

- **Closing a month** came with release 2. A client who closes no month can still get an entry for an earlier month. It is never hidden: the entry has its real time of saving, and a tax return that was handed in keeps its figures and shows the difference.
- **An accountant can still choose a wrong exchange rate on purpose** by ticking the question. The rate stands on the document and in the journal.
- **A cash sale that nobody writes down** is invisible to every system. Counting the cash box shows it when something is missing.
- **A changed bank account of an employee or supplier** is in the activity log, but no second person has to confirm it yet. That comes with paying in release 3 (block F14). Corex pays nobody until then.
- **Income tax tables** came with block F15. The figures for Liberia are from public sources and wait for a licensed accountant.
- **One outside package has a new notice** (`minimatch`, moderate, 30 December 2026). It is used only while the apps are built, never with anything a visitor sends. It concerns all products and is left to the next general update.
