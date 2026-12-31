# Corex Finance: the plan

How Corex Financial Management becomes a complete accounting system, block by block. For small and medium businesses first, and for NGOs after. The screens are the mock-ups shown with this plan.

Status: approved by the owner on 30 December 2026, with 22 changes that are worked in below. Work happens on the branch `claude/finance`, in four releases.

## On one page

**What it does.** The owner of a business sees what they have, who owes them, what they owe and what they earned. The accountant sees complete books behind the same figures.

**Two faces, one set of books.** The owner reads "Money in" and "Who owes you". The accountant reads journal entries and the trial balance. There is one ledger, so the two can never disagree.

**Every entry has two equal sides.** The database refuses anything else. Nothing that is booked can be changed or deleted, by anybody. A mistake is corrected with a new entry.

**Without internet.** A business can keep its books for a week or more without a connection: money in and out, invoices with their PDF, bills, search and reports. Everything arrives once, in order, later.

**Any currency, and Liberia first.** Currencies without decimals or with three work too. Taxes and payroll rules are settings with a start date, never written in the code. Only Liberia is offered as ready. Other countries can be set up by hand, and the screen says what is not covered.

**Three packages.** Basic, Business and NGO. A client moves to a bigger one without moving any data.

**A look of its own.** Three sheets of a receipt book: white is booked, yellow waits, pink needs attention. The colors always come with a word and a sign.

**A light menu on the side.** The owner chose this on 30 December 2026. It can be folded to small icons, and the open page looks like the index tab of a binder. The owner and the accountant each get their own list of pages. On a phone there is a bar at the bottom, and "More" opens the whole menu.

**Four releases, 22 blocks.** The live demo keeps working after each release, and nothing it can do today disappears.

## How the work goes

1. The business starts with six steps: what kind of business; country, currency, time zone, first month of the business year and tax; what it had on the first day; logo; people; devices.
2. Staff write down money in and money out, with a photo. The owner or staff send invoices. Bills from suppliers are added when they arrive.
3. Each of these writes its own journal entry. Nobody has to know about it.
4. The accountant uploads the statement of the bank or mobile money and matches it with the books.
5. Taxes and payroll follow the client's own settings and show what must be handed over.
6. Bills and salaries are paid through a payment run: one person prepares, another approves.
7. Cash boxes are counted, and after a short checklist the month is closed. From then on it does not change.
8. Reports are ready at any moment, and every number opens to the entries behind it.

## Choices a careful accountant would make

These are my suggestions. The client can change those marked as a setting.

- **An invoice counts when it is sent,** not when it is paid. Reports can also be shown on paid basis. Setting.
- **Goods bought to sell are stock** until they are sold (with the stock feature). Without it they are a cost when they are bought. Setting.
- **What the owner takes out for private use is not a cost.** It has its own button, because this is the mistake small businesses make most.
- **Salaries count in the month they were earned.** Approving a payroll books the cost and what is owed to staff, the tax office and social security. Paying makes those debts smaller.
- **Something paid in advance,** such as a year of rent, can be spread over the months.
- **Costs of a month for which no bill came yet** can be estimated at the month's end. The estimate goes back by itself on the first day of the next month.
- **A customer who will never pay** is written off with a reason. The invoice stays visible.
- **At the end of a year** the profit moves to "Profit kept from earlier years" by itself. Nobody makes that entry by hand.
- **The business year begins in any month.** It is chosen on the first day. NGOs often follow the year of their donor.
- **Cash in a foreign currency gets its real value for good.** Only open invoices and bills go back on the first day of the next month. See "Currencies" below.
- **Tax that may not be claimed back** belongs to the cost of what was bought. Setting for each tax.
- **Money given to somebody to buy something** is not a cost yet. It is owed by that person until the receipts and the change come back.

## Who can do what

**Owner**

- Everything the others can do, and the package's settings
- Alone: open the latest closed month again, close a year, approve year-end entries, choose which devices keep the books, set limits
- Never approves what they prepared, if there is a second person

**Admin**

- Daily work, users, settings, taxes, bank accounts, payroll, reports
- Approves payment runs and large expenses of others
- Cannot open a closed month, and cannot make somebody Owner

**Accountant**

- All daily work, journal entries, bank matching, tax, payroll preparation, closing a month
- Prepares payment runs. Approves only if the Owner allows it, and never their own
- Asks the Owner to open a closed month
- Cannot manage users or limits

**Staff**

- Money in and out, with photos. They see their own entries
- If the Owner switches it on for that person: quotes, invoices and payments received, or bills, or stock and hours
- Never salaries, bank balances, reports, exports or cancelling

**Outside accountant or auditor**

- Reads the books, reports, documents and the activity log, and can export them
- Changes nothing. Salaries of single people are hidden unless the Owner shows them
- The access has an end date, and every export is written down

**Customer**

- One invoice or statement behind a private link, without an account

The rules about two people count people, not roles. A business with one person can switch them off after a clear warning, and every report of approvals then says "approved by one person".

## Rules the system must keep

FIN-01 to FIN-08 stay, with these changes:

- **FIN-01** An entry needs a date, account, currency, amount and category. New: it may be split over several categories, and each part needs one.
- **FIN-04** A transfer leaves the total of all balances unchanged. New: between two currencies, the bank's fee and the exchange difference are booked on lines of their own, and the total changes by exactly those lines.
- **FIN-05** Nothing booked is deleted. New: cancelling something from a closed month is booked in an open month. Today it is booked on the old date, which would change a closed month.
- **FIN-06** Payroll approval and payslips stay as they are. New: the cost is booked at approval, and the deductions are shown as owed to the authorities. Today only the amount paid out is booked.

Each rule gets a test with its number, first in the database and then on the screen. "Two at once" means that the test really sends both requests at the same moment.

**The books**

- **FIN-09** The two sides of every entry are equal, in the main currency, to the last cent. _Test:_ thousands of random documents; an entry that is one cent off, written directly to the table as the server itself, is refused.
- **FIN-10** What is booked is never changed or deleted, by any role or by the server. _Test:_ change, delete and empty every ledger table as each role and as the server.
- **FIN-11** Every document is booked once, and every report is calculated from the ledger. The list of open invoices is always the same as "Customers who owe us", and open bills the same as "Suppliers we owe". _Test:_ book the same document twice at once; compare both lists with the ledger after every step of the test year.
- **FIN-12** A correction is a new entry. It points to the old one and says why, and both stay visible. _Test:_ correct an entry of an open and of a closed month, and read both reports again.
- **FIN-13** Starting balances are accepted only when both sides match. Customers, suppliers and stock add up to their totals. Uploading the same file twice adds nothing. _Test:_ files with a missing row, one cent off, and sent twice.
- **FIN-14** The balance sheet balances on every single day. _Test:_ check each day of the test year.
- **FIN-64** Both sides of an entry are also equal for each grant, not only in total. The place for the grant is in the ledger from the first block. _Test:_ an entry that is equal in total but not for one grant, written directly to the table, is refused.
- **FIN-65** The business year and the time zone are chosen on the first day. "Today", the end of a month and the end of a year follow the clock of the business, never the server's. _Test:_ a business in Monrovia and one in Auckland at the same moment around midnight; years that begin in July and October.

**Currencies and rounding**

- **FIN-15** Any currency works, with no decimals, two or three. Amounts are whole numbers of the smallest unit, and two currencies are never added together. _Test:_ the same business in Japanese yen, US dollars and Kuwaiti dinars, and with the largest allowed amounts.
- **FIN-16** Parts always add up to the total. The leftover cent goes to the part that lost most in rounding, and to the first one when they are equal. The phone and the database give the same answer. _Test:_ one million random splits on both.
- **FIN-17** A changed rate books its gain or loss by itself: when a foreign invoice or bill is paid, and at the month's end for what is still open. For open invoices and bills the month-end entry goes back on the first day of the next month. _Test:_ worked examples by hand, with part payments at three different rates.
- **FIN-63** For cash, bank and mobile money in a foreign currency the difference is booked for good, at the month's end and at the moment the balance reaches zero. A box with nothing in it is worth nothing in every currency. _Test:_ a box in Liberian dollars, books in US dollars, a different rate each week, emptied in the middle of the month; also with an entry that arrives late.

**Selling**

- **FIN-18** An invoice number is never used twice, and a missing one is seen. _Test:_ two devices without internet, a device that is lost, twenty invoices at once.
- **FIN-19** An invoice that was sent does not change. It is corrected with a credit note, which can never be higher than what is left of the invoice. _Test:_ two credit notes at once; a tax rate, price, name or address changed afterwards.
- **FIN-20** Deposits, part payments and refunds never add up to more than was received. What is paid too much stays as credit of the customer. _Test:_ the same payment twice, two payments at once, a refund of a used deposit.
- **FIN-21** A private link shows one document and cannot be guessed. It can be switched off, and it ends after a time the client chooses. The open is written down, without following the reader. _Test:_ changed and guessed links, many tries, a link that was switched off.
- **FIN-22** A repeating invoice or bill is made once for each period, also when nobody opened the system for a month. _Test:_ run it twice at once, on the 31st, in February, and after a long break.
- **FIN-23** Reminders stop when the invoice is paid, never go out twice, and nothing is ever sent from a demo. _Test:_ pay between planning and sending; try to send as every role in a demo.

**Buying**

- **FIN-24** The same bill is noticed: the same supplier and number however it is typed, or the same amount and nearly the same date. The first is refused, the second is asked about. _Test:_ spaces, small letters, zeros in front, two people at once.

**Taxes**

- **FIN-25** The tax rate of the document's date is saved on every line. A changed rate never changes an old document. No rate is written in the code, and a starting setting works only after the client confirmed it. _Test:_ a document before, on and after the day of a change, inside and on top of the price; a search for rates in the code.
- **FIN-26** The tax summary is the same as the tax accounts in the ledger. A period that was marked as filed keeps its figures, and later changes to it are listed. _Test:_ credit notes, late bills and corrections after filing.

- **FIN-66** A bill can be only tax, as at customs for imported goods. It counts as tax paid and not as a cost, and it can point to the bill of the goods. _Test:_ a customs bill with and without the bill of the goods.
- **FIN-67** Tax that may not be claimed back, in full or in part, belongs to the cost. The summary shows it on a line of its own. _Test:_ all, half and nothing claimable on one bill, to the last cent.
- **FIN-68** Tax is due when an invoice is sent or when it is paid: a setting of the country, with a start date. When it is due on payment, it waits on its own account until then. _Test:_ part payments across two periods, both ways; a change of the setting with open invoices.
- **FIN-69** When more tax was paid than collected, the rest is carried to the next period or asked back. The client chooses, and the money coming back is booked once. _Test:_ three periods in a row, both ways.
- **FIN-70** A tax return can be in the country's own currency at its official rate, also when the books are in another one. The rate and its source are kept with the return. _Test:_ books in US dollars, return in Liberian dollars, checked by hand.

**The bank and the cash box**

- **FIN-27** A line of a statement counts once, however it arrives: uploaded twice, in overlapping files, or uploaded first and connected later. Two real payments of the same amount on one day both stay. _Test:_ all of these in different orders.
- **FIN-28** A matching can be finished only when the difference is zero or fully explained. The finished report is kept and does not change. _Test:_ finish with one cent open; cancel a matched entry.
- **FIN-29** An uploaded file is only read, never run. Formulas, hidden sheets, very large files and wrong file types do no harm, and exports never start a formula. _Test:_ a set of harmful files.
- **FIN-71** A cash box is counted, compared with the books, and a difference needs a reason. The difference is booked, and the report of the count is kept and never changes. _Test:_ too much, too little, two people counting at once, an entry that arrives after the count.
- **FIN-72** Money given to a member of staff to buy something stays open under their name until receipts and change together make the full amount. _Test:_ receipts over and under the amount, change in another currency, two receipts sent twice.

**Reports**

- **FIN-30** Every number opens to entries that add up to exactly that number. PDF and Excel show the same totals as the screen (FIN-08). _Test:_ open every number of every report of the test year.
- **FIN-31** Paid basis and invoice basis both come from the same ledger, and the difference between them can be explained. _Test:_ both by hand for the test year, with part payments and tax.

The reports of Basic, one by one. Each is tested against the test year worked out by hand.

- **FIN-73 Profit and loss:** what was earned, less what it cost. It ends at the same profit as the balance sheet shows for the period.
- **FIN-74 Balance sheet:** what the business has is always what it owes plus what belongs to the owner.
- **FIN-75 Cash flow:** daily work, things bought to keep, loans and the owner's money. It ends at exactly the change of all cash, bank and mobile money, with the effect of exchange rates on its own line.
- **FIN-76 Trial balance:** every account once, both columns equal, and each balance the same as in the general ledger.
- **FIN-77 General ledger:** every line of every account, with a balance that runs on without a gap between two periods.
- **FIN-78 Who owes us, and for how long:** by due date in the groups not due, 1 to 30, 31 to 60, 61 to 90 and more. The total is the same as "Customers who owe us" on that day, also for a day in the past.
- **FIN-79 Whom we owe:** the same for suppliers.
- **FIN-80 Sales by customer:** without tax, less credit notes. The total is the same as sales in the profit and loss.
- **FIN-81 Sales by product:** the same total, with quantities. Lines without a product have their own row.
- **FIN-82 Tax summary:** tax collected, tax paid and the difference, the same as the tax accounts (FIN-26).
- **FIN-83 Statement of a customer or supplier:** what was bought, paid and is open, in the currency of the documents. It ends at the open amount.
- **FIN-84 Statement of one account:** a cash box, bank or mobile money, in its own currency, with a running balance.

**Closing**

- **FIN-32** Nobody can add, change or cancel anything in a closed month, not even when they press at the same moment as the closing. _Test:_ fifty entries while the month is being closed; the server itself; a device with a wrong date.
- **FIN-33** A month closes only when bank and mobile money are matched, cash boxes are counted, no drafts are left, and every allowed device was connected after the last day of the month. The server cannot know what is on a silent device, so each one is listed by name and counts as an exception. An exception needs a reason, and the report shows it. _Test:_ each condition open, one at a time; a device that was last seen on the last day.
- **FIN-34** Only the Owner opens a closed month again, with a reason and their password, and only the latest closed one. Opening an older one would change the balance sheets of the closed months after it, so its correction goes into the open month. After three days it closes by itself, by the clock of the server. _Test:_ every other role, a wrong password, March while April is closed, one second before and after the end.
- **FIN-35** The report before and the report after are both kept. If the tax was filed, the system says so. _Test:_ open, change and close, then compare both reports.
- **FIN-36** A closed year is never opened again. Year-end entries of the auditor are booked on the last day with their own mark, and only after the Owner approved them. _Test:_ every role; reports with and without those entries.
- **FIN-85** Year-end entries also change the starting balance of the new year. For every month of the new year that is already closed, the report before and after is kept, and it says clearly that the starting balance changed. _Test:_ entries for December while January to March are closed.
- **FIN-37** Work from a device for a month that was closed in the meantime waits under "Needs attention" with its real date. It is never lost and never slips in. _Test:_ send it before, during and after closing.

**Without internet**

- **FIN-38** What was done without internet arrives once, in the right order, with the time it really happened. _Test:_ send it twice, in parts, from two windows, and close the browser in between.
- **FIN-39** On the device, reports show the same figures as the server would for the same entries, and say "as of". _Test:_ the test year on both, compared to the cent.
- **FIN-40** Only devices the Owner allowed keep the books, and never more than the client has. A device holds only what its person may see: never single salaries, bank details of suppliers or staff, or passwords. _Test:_ read everything on the device as each role.
- **FIN-41** When two people changed the same thing, nothing is lost in silence. _Test:_ each kind under "Who wins" below.
- **FIN-42** Signing out clears the device and warns first about work that was not sent. A blocked device clears itself when it connects, or when its time is over. _Test:_ each way, with work waiting.
- **FIN-43** The clock of a device is never trusted. Its difference is measured, and an entry in the future or far in the past waits for a person. _Test:_ clocks one day, one month and ten years wrong.
- **FIN-86** The copy on a device opens with a fingerprint or face where the phone allows it. Without that, a device that holds reports asks for a password of at least 12 characters, and a device of Staff for a PIN of 6 digits. After 10 wrong tries the copy is removed. _Test:_ each way, each role, the tenth try, and a copied storage without the key.

**What clients notice every day**

- **FIN-87** Invoices, quotes, receipts, statements and reminders can be sent by WhatsApp. It opens WhatsApp with the text and the private link or the PDF, and the person presses send. Corex sends nothing itself, and in a demo the button only shows the text. _Test:_ each document, a number without country code, no number.
- **FIN-88** Every invoice says how to pay: mobile money numbers and bank account of the business, with the invoice number as reference. These numbers change only after a second person has confirmed them, as in FIN-49. _Test:_ change them before, during and after confirming; an old PDF keeps what it said.
- **FIN-89** Behind the private link the customer can write "I have paid", with their reference. It is a message for the business and never books anything. _Test:_ many messages, a formula or a link in the text, an invoice that is already paid.
- **FIN-90** Totals from another Corex system come in one way: once for each day and shop. The same day sent again changes nothing, and a corrected day replaces it with a visible correction. _Test:_ twice at once, a changed amount without a new version, a day in a closed month, totals that do not add up.
- **FIN-91** An invoice can carry a number, a code and a time from a tax office or its device, which arrive later. They are added once and change nothing else. _Test:_ twice, with another number, on a cancelled invoice.
- **FIN-92** A country is shown as ready only when three questions are answered with a source: may an invoice be made without internet, does the tax office give the number, must the return be sent by software. For every other country the screen says in one clear sentence what is not covered. _Test:_ choose a country that is not ready.
- **FIN-93** All words of the product are in one place, and numbers and dates are written the way of the country. _Test:_ a search for words outside that place; a pretend language on every page.
- **FIN-94** A list shows at most 10 rows at a time, with pages, and the same row is never on two pages. Totals always count every row. _Test:_ 10, 11 and 1,001 rows; new rows while turning pages.
- **FIN-95** A button that saves shows that it is working and cannot be pressed twice. The same form sent twice is saved once. _Test:_ a slow connection and two fast clicks on every form.
- **FIN-96** The look and words of the client's documents are settings: logo, color, layout, the words at the bottom, which columns are shown and the start of the numbers. A document that was sent keeps the look and words it had. _Test:_ change each setting after sending.

**People and packages**

- **FIN-44** Every role sees and does only what is written above, on the screen and behind it. _Test:_ every table and function as every role.
- **FIN-45** One business never sees another. _Test:_ the shared test of all products.
- **FIN-46** A part that was not bought is closed in the database too, not only hidden. After a change to a smaller package, everything can still be read and exported. _Test:_ each function with its feature off.

**Paying (Business)**

- **FIN-47** Whoever prepares a payment run cannot approve it. The approval counts for exactly what was seen: any change asks for a new one. _Test:_ one person with two roles; change a run between looking and approving.
- **FIN-48** A bill or salary is never paid twice. _Test:_ two people put the same bill in two runs at once, and pay it by hand at the same time.
- **FIN-49** Nothing is paid to new bank details until a second person has confirmed them. The old details stay in the history. _Test:_ change them before, during and after approval.
- **FIN-50** A payment is booked only when it is marked as paid, with its reference. A failed one goes back to open. _Test:_ paid, failed and partly paid in one run.

**Payroll, budgets and the rest (Business)**

- **FIN-51** Tax with steps, employer's parts and advances follow the setting that is valid in that month. Payslips, lists for the authorities and the ledger agree. An advance is never paid back too much. _Test:_ salaries on, below and above each step; a rate changed in the middle of a year.
- **FIN-97** A salary in one currency with tax steps in another uses the rate of that payroll. The rate, its date and its source are kept on the payslip. _Test:_ a salary in US dollars with the steps in Liberian dollars, by hand; the rate changed afterwards.
- **FIN-98** A yearly tax table works for somebody who starts in June, gets a bonus or leaves, in the way the country asks. See "Payroll with a yearly table". _Test:_ all three by hand, both ways.
- **FIN-52** An expense above the limit needs a second person. Splitting it does not get around that. Neither does a false exchange rate, also when it was saved first, nor a transfer that costs that much. _Test:_ at the limit, one cent above, and in three parts on one day.
- **FIN-53** A project, branch or department never changes the total. All parts together are the whole business. _Test:_ add up every report by part.
- **FIN-54** Stock value in the list is the same as in the ledger. Average cost is calculated in the order things happened. Selling more than there is gives a warning, and the cost is corrected when the goods arrive. _Test:_ late purchases, returns, counts, and two sales of the last piece.
- **FIN-55** What the business owns loses value once each month, never below what is left at the end. _Test:_ run twice at once, sell in the middle of a month.
- **FIN-56** Every loan payment is split into loan and interest, and the last one ends at zero. _Test:_ a plan with rounding, an extra payment.
- **FIN-57** Hours are paid once and billed once. _Test:_ the same hours in two payrolls and on two invoices.
- **FIN-58** The forecast uses each open amount once and shows the first day the money runs low. _Test:_ worked by hand for 90 days.
- **FIN-99** Tax kept back from a supplier is a debt to the tax office from the day of the payment. The bill is paid in full, the supplier gets the rest, and the tax is handed over once. _Test:_ with and without sales tax, part payments, another currency, a payment run, a cancelled payment, handed over twice at once.
- **FIN-100** A cost that belongs to several months gives each month its part, to the cent, never before the month begins. All parts together are the cost. _Test:_ rounding, a part of a bill, ended early, undone, run twice at once, a closed month.
- **FIN-101** A budget changes nothing in the books. Planned and real use the same categories, months and way to count as the profit and loss. _Test:_ against the profit and loss, both ways to count, a year that does not start in January.
- **FIN-102** The project or branch of something booked can be chosen again while its month is open. No amount changes, and who changed it and what stood there before is kept. _Test:_ an invoice with a payment and a credit note, a closed month, somebody without the right.
- **FIN-103** The pay of somebody counts for their branch, and for the projects of their hours. A monthly salary is shared over projects only when the hours of a normal month are known. _Test:_ worked by hand, with two currencies and the employer's part, to the cent.
- **FIN-104** Each person writes down only their own hours. Nobody but the Owner approves their own. _Test:_ staff for somebody else, an accountant with hours of their own, hours that were approved, paid or billed.
- **FIN-105** An order books nothing. Goods that come before their bill are stock at once, at the price of the order, and a debt that waits for the bill. The bill puts the real price right and the goods count once. _Test:_ parts of an order, a dearer bill, two bills for one delivery at once, a delivery taken back.
- **FIN-106** Freight and customs on a bill belong to the goods of that bill, shared by what they are worth, to the cent. _Test:_ rounding, another currency, goods that are sold already.
- **FIN-107** A count is true for its own time. What was sold later is taken off, and something earlier that is written down late changes the difference, never the number that was counted. _Test:_ a late sale, a late bill, two counts, a count from a device without internet.
- **FIN-108** What was there before, and what left without an invoice, is written down with its cost and can be taken back. _Test:_ each way a start can stand in the books, lost, used, taken by the owner, taken back in a closed month.
- **FIN-109** The list of what the business owns is what stands in the books: nothing is on it that was not bought, nothing is on it twice, and what is not on it yet is shown. _Test:_ two people take the same bill, a bill is cancelled, the report against the balance sheet on several days.
- **FIN-110** What is sold or gone leaves the books with everything it lost, and the difference to what it brought is the profit or loss. _Test:_ sold in the middle of a month, three times at once, taken back months later.

**NGOs**

- **FIN-59** Money with a purpose is kept apart. Before it is spent on something else, the system warns, and the Owner decides with a reason. _Test:_ spend it as each role, also in parts and through a transfer.
- **FIN-60** The donor report has the same figures as the ledger, in the donor's currency, at the agreed rate. _Test:_ worked by hand, with two rates.
- **FIN-61** Shared costs are always divided completely, to the last cent, with the key that was valid on that day. _Test:_ three grants with 33.33% each, and a changed key.
- **FIN-111** A grant counts as income as it is spent, unless the Owner or accountant chose otherwise. What came and is not spent stands as received for later, what was spent before it came stands as owed by the donor. Both are zero before a grant is finished, or the Owner says why not. _Test:_ worked by hand, more and less than was agreed, a changed amount.
- **FIN-112** The own bank account of a grant is only for that grant. Money that leaves it for something else is money with another purpose, also with a transfer. _Test:_ an expense, a transfer there and back.
- **FIN-113** A cost can be moved to a grant or away from it while its month is open. The entry of that day moves with it, and the report changes with the books. _Test:_ a paid bill, a bill in parts, back again.

**Connections**

- **FIN-62** Access keys of banks and payment companies are kept only on the server, encrypted. They never reach the browser, a device, a log or an error message. _Test:_ search every answer, log and device for a sample key.

## How the database guarantees it

**Both sides are equal**

- An entry and its lines are saved together in one step. When the step ends, the database adds up both sides. If they differ, or there is only one line, nothing is saved.
- No role may write to the ledger tables, also not the server's own key. Only the booking functions can, and they check the person first.

**Nothing booked changes**

- The ledger tables refuse every change and deletion, for everybody.
- Drafts are never in the ledger. An invoice is booked at the moment it is finished.
- When a month closes, its totals and a fingerprint of its entries are saved. Every night the system calculates them again. A difference is shown to the Owner and to Corex.

**A closed month stays closed**

- There is one row for each month. Booking an entry first takes hold of that row and looks if the month is open. Closing takes hold of the same row alone, so it waits for entries that are being saved, and later ones find the month closed.
- A month that was opened again has an end time. Every booking compares it with the server's clock, so the month closes by itself and does not depend on a scheduled job.
- A closed year has no function that opens it.
- Only the latest closed month can be opened. The function looks for a later closed month first and refuses if there is one.

**Every grant is equal too**

- Every line of an entry can carry a grant. When the step ends, the database adds up both sides once for the whole entry and once for each grant, and once for the lines without one.

**A bill is paid once**

- Each bill can be in one open payment run only. The database has a rule for that, so two people at the same moment cannot both win.

**What this does not cover.** Somebody with full access to the database at the hosting company could get around these rules. The nightly check, the activity log and the backups are there to notice it.

## Currencies, rounding and the last cent

- **Main currency.** Each business has one. It can be changed only before the first entry.
- **Every line keeps four things:** the amount, its currency, the rate, and the amount in the main currency. They never change.
- **The rate** is written the way people say it, for example 184.50 Liberian dollars for one US dollar, with up to 10 decimals. The rate of the day is offered and can be changed. A rate that is far from the last one asks "Are you sure?".
- **Where rounding happens:** quantity times price for each line; the tax once for each rate on an invoice; changing into the main currency; percentages of a salary; shared costs. Nowhere else.
- **How:** half a cent goes up, also for negative amounts away from zero. This is what most cash registers and invoices do.
- **Tax for each line or for the whole invoice** differs between countries. The whole invoice is the start setting.
- **The last cent.** The total is calculated first. The parts are rounded down, and the leftover cents go one by one to the parts that lost most. When equal, the first line gets it. So the parts always make the total, and everybody gets the same answer.
- **Cash rounding,** for countries without small coins, is a setting. The difference goes to its own account.
- **Gain and loss from rates, open invoices and bills.** When one is paid, the difference is booked at once. At the month's end, what is still open is valued at the last rate, and that entry goes back on the first day of the next month, so it never counts twice.
- **Gain and loss from rates, cash, bank and mobile money.** These accounts are valued at the last rate at the month's end, and that entry stays. When a payment brings the balance of such an account to zero, whatever is left in the main currency is booked as gain or loss on the same day. So an empty box never shows a value.
- **An entry that arrives late,** from a device without internet, is looked at in the same way for its own day.

## From today's tables to the ledger

- New files in `packages/db/finance/migrations` add the new tables. The old migrations and `packages/db/core` stay as they are.
- Every old entry is booked in the ledger once, with its own date, rate and amounts: money in and out, transfers, cancelled entries with their reversal, invoices, payments and paid payrolls. Nothing is invented or rounded again.
- The start balances of cash, bank and mobile money get the other side "Starting balances".
- Old paid payrolls stay as they were booked: the amount paid out. The new way starts with the first payroll after the change.
- Customers, suppliers, categories, employees, invoices, receipts and photos keep their ids, so old links go on working. The old tables can then only be read.
- **The check, before and after, to the cent and for each currency:** the balance of each account; income and costs by category and month; open and paid amount of each invoice; the statement of each account; the payroll totals; the number of receipts and photos. The four reports of today must show the same figures on paid basis.
- The change runs in one step. If one figure differs, nothing is saved and the list of differences is shown. The result of the check is kept.
- It is tested with the demo of today, with mixed currencies, and with cancelled and half-paid invoices.

## What works without internet

**Works fully**

- Money in and out with photos, counting a cash box, customers and suppliers, quotes, invoices with their PDF, payments received, bills, stock counts, hours, search
- Reports, calculated on the device and marked "as of" the last connection
- Sharing an invoice PDF from the phone, if the phone finds a way

**Waits for the internet, and the screen says why**

- Approving, payment runs, payroll approval: so that nothing is paid twice
- Closing or opening a month: so that every device has sent its work first
- Bank matching: bank lines are not kept on devices
- Cancelling and credit notes: so that nobody hides a payment while nobody can see it
- Users, settings, devices, and changing bank details
- Email and reminders. They are kept ready and go out later

**How it travels**

- Each action is a new record with an id made on the device. It is kept in the device's own list and sent strictly in order, one window at a time.
- The server first stores the record, then books it. Sent twice, the second is recognized. A photo is sent after its entry, in pieces that can continue.
- The device sends the document, never the ledger lines. The server books it again by its own rules, and that result counts.
- When it is connected, the device gets only what changed since the last time.

**Invoice numbers**

- **Start setting: a series for each device.** The office computer writes INV-A-0231, the shop phone INV-B-0118. The Owner's list shows the last number of every device and every missing one.
- **For countries or clients that want one series without gaps:** one chosen device holds the series and can use it without internet. Others make a draft that gets its number when it is connected. The screen says so before the customer waits.
- A number is given when the invoice is finished, not for a draft. A cancelled invoice keeps its number.
- **A lost device:** the server knows the last number it received. The Owner closes the series with a written reason, and later numbers of that device are marked. The backup file can bring the missing invoices back.
- Within the EU, one or more series are allowed if each number is unique (VAT Directive, article 226). Some countries ask to register a series first, and some give every invoice a number from the tax office at the moment of sale. The second kind cannot work without internet in any system. This is checked for each country before it is offered as ready (FIN-92).

**Who wins**

- **Booked entries:** nobody. Both stay, because they are only added to.
- **Two payments for one invoice from two devices:** both stay. If it is too much, the rest is credit of the customer, and the accountant is asked if it was the same payment.
- **Two bills with the same supplier and number:** the first is booked, the second waits under "Needs attention".
- **A customer, supplier or item:** changes to different fields are both kept. For the same field the one that reached the server first stays, and the other is shown with both names and a button to use it.
- **A draft invoice changed by two people:** both versions stay, and the person who opens it sees both.
- **A stock count:** a count is true for its own time. Later sales are taken off. Of two counts, the later one counts and the other is shown.
- **Hours:** each person writes only their own.
- **A price or tax rate that changed in the meantime:** the invoice keeps what the customer saw. A wrong tax rate for that date goes to "Needs attention".
- **A person who lost their access while offline:** their work is stored and shown to the Owner, and not booked by itself (OFF-03).

**Always visible**

- The top of every screen says "Online, all sent" or "No internet, 4 waiting", with a list and the time of the oldest one.
- After 2 days without a connection the sign becomes a warning. After 7 days it asks for a backup file. The Owner sees every device that is silent. A silent device is never taken for one with nothing to send.

**Safe on the device**

- The Owner allows each device by name. All others only show the pages while they are connected, and can save new money in and out as today.
- A device keeps the books for 14 days after its last connection. The client can choose 1, 7, 14 or 30 days. After that the copy is removed, and only the work that was not sent stays.
- Staff get names, items and prices, and their own entries. Reports and balances go only to the Owner, Admin and Accountant. Payroll appears as one total without names.
- **Opening the copy:** with a fingerprint or face where the phone allows it. Six digits can be guessed quickly by somebody who copied the storage, so a device that holds reports asks for a password of at least 12 characters if there is no fingerprint or face. Staff, whose devices hold much less, can use a PIN of 6 digits.
- A lost device can be blocked at once. It clears itself when it connects. If it never does, the lock of the copy and the 14 days protect it, and the handbook says so honestly.
- **The browser can throw data away.** The app asks for lasting storage at every start and shows the answer. It explains how to put it on the home screen, which helps most on an iPhone. It offers a backup file of unsent work, which only this client's system can read.

**A cheap phone and 50,000 entries**

- Older closed months are kept as totals, and the entries of 13 months in one packed piece for each month. So a report reads a few pieces and not 150,000 lines.
- The goals, on a phone slowed down to a quarter and with a 1 Mbit connection: first copy within 3 minutes, dashboard without internet within 2 seconds, profit and loss within 2 seconds, search within half a second, saving within half a second. Block F4 measures them first with made-up data, when it is still cheap to change the way the copy is built, and block F13 again. The real numbers go into the handover, also if a goal is missed.
- Measured again in block F13, with 50,000 entries over three years, 5,000 invoices and 1,500 customers: whole copy 23 seconds (30 MB on the device), start page 0.7 seconds, profit and loss of three years 0.2 to 0.3 seconds, search 0.3 seconds, saving 0.4 seconds. Every report was the same as on the server. With internet, pages of this business open in 0.1 to 0.4 seconds on a fast line.

## The data, and who may read and change it

Nobody changes a table directly. All writing goes through functions that check the person and the feature. "Office" means Owner, Admin and Accountant. The auditor reads what the office reads, except where it says so.

**The ledger**

- `chart_accounts`: office reads, Accountant and above change. An account with entries can be closed but not removed
- `journal_entries`, `journal_lines`: office reads. Only added to, by the booking functions
- `business_years`, `months`, `month_reports`: office reads. The closing functions write
- `correction_requests`: Accountant asks, Owner decides

**Money and currencies**

- `accounts` (as today, each one linked to the chart): office reads balances. Staff see only the names of accounts they may use
- `currencies`, `exchange_rates`: everybody reads, Accountant and above add
- `money_entries`, `money_entry_parts`: office all, Staff their own
- `cash_counts`: office, and Staff who hold that box
- `staff_money`: office all, Staff their own
- `day_totals`: only the server writes, office reads

**Customers, suppliers and documents**

- `counterparties` (as today, with address and tax number): everybody with that work reads
- `bank_details`: of suppliers, staff and the business itself. Admin and Owner read the full number, others the last four digits. Changed with a second person
- `items`, `price_lists`: everybody with that work reads
- `quotes`, `invoices`, `credit_notes` and their lines, `payments`, `allocations`: office, and Staff if switched on
- `bills`, `bill_lines`: office, and Staff if switched on
- `document_looks`: everybody with that work reads, Admin changes. Every sent document keeps its own copy
- `paid_messages`: what customers wrote behind the private link. Office reads
- `repeating`, `reminders`, `document_links`: office. A link is stored only as a hash
- `files`: photos and PDFs in the closed storage. They follow the right of their document

**Tax**

- `taxes`, `tax_rates` with dates, `tax_periods`, `tax_returns`: office reads, Admin and Accountant confirm
- The starting settings are a data file with a source and a date for each country

**Bank**

- `statements`, `statement_lines`, `matches`, `bank_rules`, `bank_columns`: Accountant and above
- `connections`: only the server. The key is encrypted

**Without internet**

- `devices`: the Owner. Secret as a hash, series letter, last contact
- `device_entries`: everything that arrived, with its times and result. Office reads all, others their own
- `attention`: office

**Business**

- `payment_runs`, `payment_lines`, `expense_requests`: who prepares, who approves, and the office
- `employees`, `payroll_runs`, `payslips` (as today), `pay_rules`, `staff_loans`: Owner, Admin and Accountant. The auditor only totals
- `budgets`, `projects`, `branches`, `hours`: office. Staff write their own hours
- `stock_moves`, `stock_counts`, `purchase_orders`: office, and Staff if switched on
- `assets`, `loans`: office

**NGO**

- `donors`, `grants`, `grant_lines`, `shared_keys`: office

**Packages**

- `features`: everybody reads which are on. Corex sets what was bought

Every table is in the activity log.

## The packages

**Basic**

- The ledger, chart of accounts, starting balances
- Money in and out, transfers, any currencies
- Customers, suppliers, quotes, invoices, credit notes, repeating, reminders, private links
- Bills, sales tax, bank matching with rules
- All standard reports, closing months and years
- Counting cash, money given to staff
- Sending by WhatsApp, how to pay on every invoice
- Everything without internet, on 3 devices

**Business:** Basic, and

- Payment runs with two people, checks against changed bank details
- Payroll with tax steps, employer's parts, advances, lists for the authorities
- Approval of large expenses, tax kept back from suppliers
- Budgets, cash forecast, projects, branches and departments
- Stock and purchase orders, hours, what the business owns, loans
- 10 devices

**More devices** than the package has can be bought one by one. Corex sets the number: `pnpm finance:package --schema <name> --devices <number>`. The price is not in the repository.

**NGO:** Business, and

- Grants and donors, money with a purpose, donor reports, shared costs
- Reports with the names NGOs use

**How it is switched**

- Each part is a feature, as in Hospital & Clinic. Corex sets the package with one command: `pnpm finance:package --schema <name> --set basic|business|ngo`.
- **Bigger:** works at once. No data moves, and nothing has to be set up again.
- **Smaller:** nothing is deleted. What belongs to the larger package can be read and exported, but not added to.
- The client's Admin can hide a part they bought and do not use.
- Until release 3 the payroll of today stays in every system, so that nothing disappears from the demo.
- In the demo a visitor can switch between the three packages, only for their own screen.

## Banks and paying: the place for later

- There is one way in for bank lines. An uploaded file and a connected bank use the same path, so matching, rules and the check for doubles exist once.
- There is one way out for payments. The first version makes a file for a bank and a list for mobile money. The client chooses the columns, because no public description of the bulk files of the Liberian companies was found. Each client gets the format from their own bank or provider.
- Both have a pretend company for the tests. In the product, the buttons are visible only when a real connection is switched on.

**Companies that could connect banks,** as read on their own pages on 29 December 2026. Prices are what they publish.

- **Plaid.** 20 countries, mostly North America and Europe. Pay for what you use, without a monthly minimum; the larger plans, and all plans for businesses in the UK and EU, on request. Open for new customers.
- **Salt Edge.** More than 50 countries, the widest list. Price on request. Licensed in the EU itself, with a program for partners that have no license of their own.
- **Yapily.** 17 to 19 countries, all in Europe. Price on request.
- **GoCardless Bank Account Data.** Its page describes the United Kingdom only. Other reports say that new customers are no longer accepted, so this must be asked.
- **Mono.** Nigeria, and by its page also Ghana and South Africa. NGN 50,000 a month for up to 100 accounts, plus NGN 100 for each live request. Open for new customers.
- **Stitch.** South Africa. Today it sells payments, not bank lines.
- **Liberia:** none of these pages names it. Uploading a statement stays the main way there.
- **What to expect on security:** a contract, a privacy statement, encrypted keys, a named person, and often questions about how Corex protects data. The pages do not list these in detail, so they must be asked before a choice.
- **My advice:** choose none now. Take the first real client abroad, then ask Salt Edge and one local company for a price for that country.

## Totals from other Corex systems

The point of sale, and later School, Hospital and Hotel, can hand over their totals. Finance only builds the place and a test (block F8). This is the format, so that other sessions can use it.

One message is one shop on one day:

```json
{
  "version": 1,
  "system": "pos",
  "shop": "randall-street",
  "shop_name": "Randall Street",
  "day": "2026-12-08",
  "revision": 1,
  "currency": "USD",
  "sales": [
    { "group": "Groceries", "net_minor": 41250, "tax_code": "GST", "tax_minor": 5363 },
    { "group": "Rice", "net_minor": 18000, "tax_code": null, "tax_minor": 0 }
  ],
  "received": [
    { "way": "cash", "name": "Till 1", "amount_minor": 40000 },
    { "way": "mobile_money", "name": "Mobile money", "amount_minor": 24610 }
  ],
  "rounding_minor": -3,
  "cash_difference_minor": -150,
  "cost_of_goods_minor": 38900
}
```

- **Amounts** are whole numbers of the smallest unit. Returned goods are already taken off. A day with only returns can be negative.
- **It must add up:** `net` plus `tax` plus `rounding` is the same as everything `received`. Otherwise the day is refused with the difference.
- **`received` is what should be there.** The cash difference is what was missing (minus) or too much when the till was counted, and it is booked on its own account.
- **`way`** is `cash`, `mobile_money`, `card`, `bank` or `credit` (the customer pays later).
- **`cost_of_goods_minor`** may be left out if the other system does not know it. Then nothing is booked for it.
- **Two currencies on one day** are two messages.
- **Once for each `system`, `shop`, `day` and `currency`.** The same message again changes nothing. Other figures for the same day are refused, unless `revision` is one higher. Then the first booking is reversed and the new one is booked, and both stay visible.
- **A day in a closed month** waits under "Needs attention".
- The first time, the accountant chooses which account each `group`, `name` and `tax_code` belongs to. Until then the day waits.
- **`received` way `credit`** is what customers still have to pay the shop. When they pay later, that day has the money as `cash`, `mobile_money`, `card` or `bank`, and the same amount as `credit` with a minus.
- **A shop with two currencies** gets one line for each currency in Finance, and the accounts are chosen for each.
- **`cost_of_goods_minor`** is booked only when the client switched it on for this shop.

How it is sent:

- **`POST /api/day-totals`** on the address of the client's Finance, with the header `Authorization: Bearer <key>`. The key is the setting `DAY_TOTALS_SECRET` of that Finance, at least 24 characters. At most 200 kB.
- **200** with `{ "ok": true, "id", "status": "booked" | "waiting", "repeated": true | false }`. "waiting" is a good answer: the day is safe, and the accountant decides.
- **401** the key is missing or wrong. **403** the subscription ended, and nothing new is taken. **400** not JSON. **413** too long.
- **422** the message is wrong, with `message` and, when it does not add up, `difference`. Sending it again does not help.
- **409** this day is here with other figures. The answer has the `revision` that is here; a correction has one more.
- No answer, or 500: send the same message again later. It never counts twice.

## Payroll with a yearly table

- **The month alone** (start setting): the regular pay of the month times 12 goes through the yearly table, and the tax is divided by 12. Somebody who starts in June pays the same each month as somebody who was there all year.
- **The year so far** (setting): the pay since January goes through the part of the table for that many months, less what was already kept back. It corrects itself when pay goes up and down.
- **A bonus** is taxed on top: the tax on a year with the bonus, less the tax on a year without it. So a bonus in one month does not push the whole salary into a higher step.
- **Somebody who leaves** gets a last payslip that shows what the year came to, and what was kept back too much or too little. Whether it is settled there is a setting of the country.
- **Another currency:** the salary is changed into the currency of the table at the rate of the payroll day, the tax is worked out there, rounded once, and changed back at the same rate. The payslip shows both amounts, the rate, its date and its source.
- Which way Liberia asks for is a question for the accountant. It is in the checklist for the first client.

## Countries

- **Only Liberia is offered as ready.** Kenya, Ghana, Nigeria, Sierra Leone and the United Kingdom, which an earlier version of this plan named, have rules the product does not cover: invoices through the system of the tax office, a cash register of the tax office, or a tax return sent by approved software.
- **Any country can be set up by hand.** The business then sees one sentence: "Corex has not checked the rules of this country. Ask your accountant if invoices must go through the tax office."
- **Before a new country is ready,** three questions are answered with a source and a date: may an invoice be made without internet, does the tax office give the number, must the return be sent by software.
- **Language.** The product is in English. All words are kept in one place, so that another language is possible later. Numbers and dates are written the way of the country.
- **Not promised:** countries with a fixed national chart of accounts, as many French-speaking countries have.

**Liberia and electronic invoices,** looked up on 30 December 2026

- The tax authority says it "is rolling out electronic fiscal devices to capture real-time transaction data, particularly in the merchandising sector". Source, December 2024: https://www.lra.gov.lr/lra-cg-jallah-outlines-liberias-path-to-automated-tax-system/
- A newspaper wrote on 24 December 2026 that the authority brings free electronic invoicing and devices for shops with the new VAT. Source: https://allafrica.com/stories/202612240412.html
- A company that sells invoicing software writes that devices are being given to selected taxpayers, and names "EFD Regulations 2021". Those regulations could not be read. Source: https://dddinvoices.com/learn/liberia-e-invoicing-in-2026-current-rules-and-what-to-prepare-for
- No law, date or technical description was found on the pages of the authority. So nobody can say yet what such a device gives back.
- **What we build:** a place on each invoice for a number, a code and a time that arrive later (FIN-91). No connection.
- **For the sales talk:** a shop that must use such a device cannot leave it out because it uses Corex. This has to be said to the client.

## Taxes and payroll: what was found for Liberia

These are starting settings with their source. A real accountant must confirm them for each client.

- **VAT: 15% from 1 January 2027.** The signed Act of December 2024 lowers the rate from 18% to 15%. That explains the sources with 18%: they quote the older law of July 2024. Source: https://www.lra.gov.lr/wp-content/uploads/2025/02/ANACTT1.pdf
- **The start date.** That Act says 1 July 2026 at the latest, but the tax authority and the Ministry of Finance both say 1 January 2027. No published law for the later date was found. Sources: https://www.lra.gov.lr/lra-commits-to-deepening-partnership-with-civil-society-on-revenue-mobilization/ and https://mfdp.gov.lr/uploads/documents/2026/11/draft-revenue-forecast-fy2027.pdf
- **A doubt about the start:** one newer page speaks of a flyer of the tax authority with 1 July 2027. The flyer itself was not found. The product shows this doubt before anybody takes the rate. Source: https://www.lookuptax.com/docs/tax-identification-number/liberia-tax-id-guide
- **Until then: GST 13%,** according to the same forecast of the Ministry. A newspaper adds that it was 12% before 1 May 2026, and that VAT is for businesses that sell for 20,000 US dollars a year or more. Both must be confirmed. Source: https://allafrica.com/stories/202612240412.html
- **Income tax on salaries,** a year in Liberian dollars: nothing up to 70,000; 5% up to 200,000; 6,500 plus 15% up to 800,000; 96,500 plus 25% above. Source: PwC Worldwide Tax Summaries, reviewed 24 September 2026.
- **Social security (NASSCORP):** 10% together, 4% from the employee and 6% from the employer.
- **Not found on an official page:** the day of the month the VAT return is due, what a VAT invoice must show, and how long papers must be kept. The accountant's checklist asks for them.

## How it looks and works on the screen

The owner approved the mock-up on 30 December 2026 and asked for this while it is built:

- **Lists show 10 rows** at most, with pages that change without a jump. Reports that are read as one page, such as profit and loss, are shown whole.
- **Tables** have a clear heading, thin lines, numbers that line up and enough air. No decoration that says nothing.
- **Invoices, receipts, quotes, statements and payslips** get a new design that fits the product, and the client can choose its look (FIN-96).
- **Most things can be changed by the client:** names and rates of taxes, numbering, days to pay, reminders, words, logo, color, limits and small rules. What may never be switched off are the rules that keep the books true.
- **Words** are short and say what happens. Every button says what it does.
- **Buttons and pages show that they are working** (FIN-95).

## The blocks

Each block ends with tests, a check for faults and a push. The database rules come first in each block, then the screens, on a computer and on a phone. From F5 on, each block says which of its parts work without internet and tests them with the connection cut.

**Release 1: Basic, the books and everyday work**

- [x] **F1. The ledger:** any currency, rounding, business year and time zone, chart of accounts for five kinds of business, entries, months, the place for grants. FIN-09, 10, 14 to 16, 64, 65
- [x] **F2. Moving over:** today's entries, invoices and payroll into the ledger, the check before and after, all screens of today working on the new books. FIN-11
- [x] **F3. The new look:** colors, fonts, page frame, side menu, phone menu, tables with pages, buttons that show their work, all words in one place, the owner's and the accountant's home, contrast test. FIN-93 to 95
- [x] **F4. Everyday money, and one thin line without internet.** First: an allowed device, one expense and one invoice made without internet, the number series, sending, booking, and one report on the device; and the speed with 50,000 entries. Then: money in and out, split, photos, transfers between currencies, cash in a foreign currency, money given to staff, customers and suppliers with statements, starting balances. FIN-12, 13, 17, 29, 63, 72, 83. Measured with 50,000 entries on a slowed phone: first copy 8.6 s, page without internet 0.37 s, saving 0.2 s
- [x] **F5. Selling:** items, quotes, invoices, tax lines, discounts, deposits, credit notes, refunds, PDF with the client's look, private link, how to pay, "I have paid", WhatsApp, the place for a tax office number. FIN-18 to 21, 87 to 89, 91, 96. The owner decided on 30 December 2026 not to wait for an accountant; the answers are added when they come
- [x] **F6. Repeating, reminders and bills,** also customs bills, emails with the PDF, paying suppliers, credit with a supplier, open bills in the starting balances. FIN-22 to 24, 66
- [x] **F7. Sales tax:** settings, the start for Liberia, tax that is not claimable, tax due on payment, carried or asked back, a return in another currency, summary, filed. FIN-25, 26, 67 to 70, 92
- [x] **F8. Reports, and release 1:** all reports of Basic, both bases, compare, open every number, PDF and Excel, totals from other systems. Then the demo with its story and tours, the test year, a security audit and the handover. FIN-30, 31, 73 to 82, 84, 90

Until release 2, people without internet write down new money in and out, with a photo, as before. Release 2 brings the new way for devices that the Owner allows.

**Release 2: Basic, complete**

- [x] **F9. Bank, mobile money and cash:** upload, columns, matching, rules, finished report, counting a cash box, the connection point with a pretend bank. FIN-27, 28, 62, 71
- [x] **F10. Closing:** checklist, closing, correcting a mistake, opening the latest month again, years, year-end entries. FIN-32 to 37, 85
- [x] **F11. Without internet, writing:** all devices, number series, everything in the list above, sending in order, fingerprint or face. FIN-38, 40, 42, 43, 86
- [x] **F12. Without internet, reading:** the whole copy, search, reports on the device, "Needs attention", who wins. FIN-39, 41
- [x] **F13. Release 2:** packages, roles, the accountant's test year again with everything, measuring with 50,000 entries again, demo, security audit, handover. FIN-44 to 46

**Release 3: Business**

- [x] **F14. Paying:** payment runs, two people, bank details, files and lists, the connection point with a pretend company. FIN-47 to 50
- [x] **F15. Payroll:** steps, employer's part, advances, salary and tax in two currencies, starting in the middle of a year, bonus and leaving, lists for authorities, the start for Liberia. FIN-51, 97, 98
- [x] **F16. Control:** large expenses, budgets, forecast, tax kept back from suppliers, spreading costs. FIN-52, 58, 99 to 101
- [x] **F17. Projects, branches and hours.** FIN-53, 57, 102 to 104
- [x] **F18. Stock and purchase orders.** FIN-54, 105 to 108
- [x] **F19. What the business owns, and loans.** FIN-55, 56, 109, 110
- [x] **F20. Release 3:** the test year with everything, demo, audit, handover

**Release 4: NGO**

- [x] **F21. Grants, donors, money with a purpose, shared costs, donor report,** and the names of reports NGOs use. FIN-59 to 61, 111 to 113
- [x] **F22. Release 4:** the test year of an NGO, last polish, demo, audit, handover, texts for the website to approve

## What I would add, and what I would leave out

**Added,** because an accountant will ask for it in the first week

- Private use by the owner as its own button
- Tax kept back when a supplier is paid, which many countries ask for (Business)
- Costs paid in advance or without a bill yet, spread or estimated
- Writing off a customer who will not pay
- An export of the whole ledger for the auditor, in one file
- The nightly check of the books against themselves

**Left out for now,** and why

- Sending tax returns to an authority, and invoices that need a live number from the tax office. Each country needs its own permission and connection
- Card payments on the invoice. That needs a payment company and a contract
- A real bank or payment connection. The place is ready
- One report over several companies. Each company has its own system
- Making products from materials, leasing rules, tax calculated for later years. Small businesses rarely need them, and a mistake is expensive
- Tax declarations and audits as a service. The system prepares figures. It does not give tax advice
- Dark colors. They come only if time is left in release 4

## Risks

- **Size.** This is the largest product so far. The blocks are ordered so that each release is useful alone.
- **Two places that calculate.** The device and the server must agree. That is why the device only shows and the server books, and the same test cases run on both.
- **A week without internet and a lost phone.** What was not sent is gone, unless there is a backup file. No system can change that. The warnings and the file make it rarer.
- **Tax rules change.** Liberia changes on 1 January 2027. Rates are settings with dates, and the checklist must be done by a real accountant.
- **iPhones** delete data of websites more easily than Android phones. Putting the app on the home screen helps, and the app checks it.
- **Other sessions** also need new migration numbers in Admin, ports and test parts. They are taken late and renumbered after merging main.
- **No real accountant has seen it yet.** The owner looks for one. The hour is prepared in [finance-accountant-hour.md](finance-accountant-hour.md): ten questions with their pictures. The owner decided not to wait for it: what an accountant may answer differently is a setting.
- **Fingerprint and face** depend on the phone. An automatic test uses a pretend one. Somebody must try it on a real Android phone and a real iPhone.

## Decided by the owner

On 30 December 2026. Each can be changed later, except where it says so.

1. **The look:** the receipt book, with a light menu on the side. Its three colors explain what is booked, waiting or wrong.
2. **Opening the app without internet after the sign-in has ended:** fingerprint or face where the phone allows it. Otherwise a password of at least 12 characters on a device that holds reports, and a PIN of 6 digits for Staff. It opens only the copy on that device, never the server. After 10 wrong tries the copy is removed, and unsent work stays locked for the same person. To send, they sign in as usual.
3. **How long a device keeps the books:** 14 days after the last connection.
4. **Invoice numbers:** a series for each device, with the other way as a setting.
5. **When an invoice counts:** when it is sent. Paid basis can be chosen for reports.
6. **Foreign money at the month's end:** open invoices and bills are valued at the last rate and booked back on the first day of the next month. Cash, bank and mobile money are valued for good. This cannot change in the middle of a year.
7. **Tax rounding:** once for each rate on an invoice.
8. **Payroll:** the cost counts at approval, with the debts to staff and authorities. The figures of old payrolls stay.
9. **Selling stock that is not there:** allowed with a warning, because deliveries are often written down late.
10. **Salaries and the outside accountant:** hidden, unless the Owner shows them.
11. **Emails to customers:** sent by the service Corex already uses, with the client's name, and answers go to the client. Many invoices may need a paid plan of that service. The owner decides then.
12. **Countries offered as ready:** Liberia only.
13. **Devices in the package:** 3 in Basic, 10 in Business and NGO. More can be bought.
14. **Bank connection and payment company:** none now.
15. **Opening a closed month:** only the latest one.
16. **Four releases,** with the first handover after F8.

No new outside packages are planned. Reading Excel files, PDF, the device database and email already exist in Corex. CSV and OFX are read by our own code.

## For developers

- **App:** `apps/finance` stays, bound to `@corex/product`. Demo schema, port and address stay the same. New roles: `auditor` beside `owner`, `admin`, `accountant`, `staff`.
- **Migrations:** `packages/db/finance/migrations/0002` and later. Core tables of the schema keep their USD and LRD checks and are no longer written for money. Finance gets its own document tables for the same reasons as Church and Hotel. Where a new name equals a core or old name (`invoices`, `payments`), the new table is `sales_invoices`, `sales_payments`. The list above uses the plain names.
- **`journal_entries`:** `id`, `entry_no` (gapless, given on the server), `entry_date`, `happened_at`, `source_kind`, `source_id`, `corrects_id`, `reason`, `kind` (`normal`, `correction`, `opening`, `revaluation`, `settled_rate`, `year_end`, `converted`), `device_id`, `created_by`. Unique on `(source_kind, source_id, purpose)`.
- **`journal_lines`:** `entry_id`, `line_no`, `account_id`, `debit_minor`, `credit_minor`, `currency`, `rate numeric(20,10)`, `base_debit_minor`, `base_credit_minor`, and the ids of contact, tax rate, project, branch and grant. Checks: exactly one side above zero, except pure exchange lines, which have only a base amount.
- **Equal sides:** deferred constraint trigger on both tables, over the entry and over each `grant_id` in it (`null` is a group too). `before update or delete` and `before truncate` raise for every role. Insert is revoked from `service_role`; the booking functions are `security definer` with an empty `search_path`.
- **Months:** booking reads the month's row `for share`, closing takes it `for update`. Locks always in the order month, document, account, by id. The end of a reopened month is compared with `clock_timestamp()`.
- **Password again:** checked on the server against Supabase Auth for this session. The result is a one-use token with a short life, bound to the action and to a hash of what was shown.
- **The day of the business:** `business_today()` from `settings.timezone`. No function uses `current_date`. The first month of the year is in `business_years`.
- **Money code:** additive files `packages/core/src/money-any.ts` (ISO 4217 decimals, largest remainder, half away from zero) and any-currency styles beside those in `xlsx.ts`. `CURRENCIES` and every current function stay the same. The same test vectors run in Vitest and in SQL. Amounts are `bigint`, and the largest allowed amount stays below 2^53.
- **Paid basis:** from `allocations`. The part paid of an invoice is spread over its lines with the largest remainder.
- **Without internet:** the shared outbox stays and goes on carrying today's entries until release 2. From F4, behind the switch `offline_books`, Finance has its own Dexie database with `device_entries`, as Hotel does: store first, then apply in a sub-transaction with the states `done`, `attention`, `settled`. `navigator.locks` for one sender. The copy follows a change number (`changes_since`). Closed months arrive as totals, 13 months as packed chunks. Posting rules on the device are for display only.
- **Device secret:** hashed cookie, as in Hotel. The copy is encrypted with a random key (WebCrypto, AES-GCM). That key is wrapped with a key from the fingerprint or face (WebAuthn with the `prf` extension, no package needed), or from the password or PIN (PBKDF2). If the phone does not give `prf`, the password is asked. A PIN only slows down somebody who copies the storage, so only Staff devices have it.
- **`SerwistProvider`:** `cacheOnNavigation={false}`, as in Hotel.
- **Design:** `apps/finance/app/globals.css` sets the same `--color-*` names again, and the fonts are Archivo and IBM Plex Sans through `next/font`. Own frame in `components/frame`, with `OfflineProvider` and `useOffline`, the user menu, sign-out that clears the device, skip link and phone menu. `theme.css` and `AppShell` are not changed. The contrast test of `packages/ui` is copied for the new pairs.
- **Words:** all texts of the app are in `apps/finance/words`, by area. A test looks for texts elsewhere.
- **Lists:** 10 rows with `range` and an exact count, or `selectAll` with a unique order, or counted in the database. Reports are database functions.
- **Shared files that get additions:** `packages/core` (money, xlsx, demo accounts and tours), `packages/db/src` (packages command, demo), `scripts/e2e-group.mjs` and `.github/workflows/e2e.yml` (own part for Finance), Admin lists for the package. None changes how another product works. The full list goes into each handover.
- **Speed test:** a script builds 50,000 entries, and Playwright measures with the processor slowed down four times.
- **SPEC.md:** Sections 9, 10 and 13 now point to this plan.
