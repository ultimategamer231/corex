# Audit of Corex Hotel (blocks H1 to H14)

Date: 25 December 2026. Scope: the whole product: the database rules, the staff's pages, the front desk without internet, the guests' booking page, bills, payments and closing the day, restaurant, companies, halls, messages, reports, the public demo, and what Hotel changed on the website and in Corex Admin. Only critical or important items are listed.

## Result

No critical defects. No way found for a stranger or a guest to read somebody else's booking, and no way to give one room to two guests. Two important and two minor weak points were found and fixed. Outside packages: `pnpm audit` lists nothing.

## Fixed during this audit

Items 1 to 3 have tests that failed before the fix.

1. **An Owner could write invoices beside the bills of the house** (important, money). Every Corex product starts with shared tables for invoices and receipts. Hotel has its own bills and does not use them, but they stayed open to the Owner past the app, straight to the database. Such a receipt would be on no page and in no closed day. They are closed now (`packages/db/hotel/migrations/0013_audit.sql`).
2. **A payment taken without internet could use an old dollar rate** (important, money). The front desk computer sends the rate it used, and the database accepted any rate the hotel had ever set. With a rate from last year, Liberian dollars counted for more than they are worth. Now the rate must have been in force within the three days before the money was taken. Otherwise the rate of now counts, and at the front desk the Manager sees it under "Needs attention".
3. **A false receipt number could make a page very slow** (minor). The list of missing receipts counts up to the last number a front desk computer used. One false number of eight digits made it count to a hundred million. Now a number that is more than a thousand ahead does not move the list.
4. **The end of a subscription** (minor, new in the main version). Corex can now close a system after the last paid day. The hotel follows the same rules on every page, the booking page and the front desk computers: for 30 days everything can be looked at and exported, and nothing new is saved. What waits on a computer stays there. A guest can always cancel. Tested in the Playwright project `hotel-ended`.

## What was checked, and held

- **Who may do what.** A script read every table and list as each of the five roles, as a stranger and without sign-in. Nothing is open without sign-in, and a stranger gets no rows. A housekeeper sees repairs and the things they found themselves, and no guest, booking or price. The restaurant sees its own bills and, of the guests, only room number and last name.
- **Every function** checks the role inside the database, also when somebody goes past the app. The Owner of another hotel gets no answer from any of them.
- **Every page, button and download** checks the role again on the server.
- **One room, one guest.** Nights and hall times are rows with one owner. Tested with twenty people at the same moment, from the front desk, the booking page and a computer without internet.
- **Money.** Nobody can change or delete a line, a payment or a closed day, not even with the key of the server. A mistake is taken back with a new line and a reason. Refunds and large discounts need a second person. The same payment sent twice counts once.
- **Closing the day.** The person who counts does not see what the system expects before the count is saved, and another person closes.
- **ID numbers** are in a table no role can read. Opening one is written down with the name of the person.
- **Forgetting a guest** also clears their name from messages, found things, events, company lists and work that came from a front desk computer.
- **The booking page.** Guests have no account. The phone keeps a long random secret, the database only its fingerprint. A link works once. The page shows free room types and prices, never room numbers or other guests. Tries from one network are limited.
- **The front desk without internet.** The copy holds today's guests and rooms, no ID numbers. Signing out removes it. Only work that was not sent yet stays, for the same person.
- **Messages** leave out room numbers and ID numbers, and go to nobody who did not agree.
- **The demo** sends no text messages and never stores a phone number, e-mail or ID number that a visitor types.

## Known limits

- **One person at the front desk can mark mobile money as found.** The reference number is kept, so the hotel can compare it with its statement.
- **The front desk can move a guest to a better room at the old price.** That is sometimes right. It is in the activity log.
- **A guest who pays cash and is never written down** is invisible to every system. The room board and the housekeepers' list show a room that was used and is not in the books.
- **After the first count of the cash, the expected amount can be seen.** A second count is possible, both are kept, and the Manager sees that it was counted again.
- **A computer without internet says itself when something happened.** A wrong clock could avoid a late check-out fee. The time of arrival at the server is kept beside it.
- **What was sold without internet has the price the computer knew.** When the menu says something else, the Manager sees the difference.
- **In the demo, visitors share the same sample hotel.** What one visitor writes, others may see until it is cleared.
- **Limits per network trust the web host.** On Vercel the visitor's address is reliable. A client who hosts the app on their own server must put it behind a proxy that sets the address itself.
- **Coverage.** Every database file and the server's entry points were read again. Layout and texts were covered by tests. Not tested: a real front desk computer over a working week, real phones, a real SMS account, printing on paper. The demo is not online yet, so its live settings were not part of this.
