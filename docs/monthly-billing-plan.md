# Monthly billing: the plan

**Status:** approved by you on 25 December 2026, and built. How to use it: section 7 of [admin-guide.md](admin-guide.md). The rules with their numbers: section 9.7 of [SPEC-ADMIN.md](SPEC-ADMIN.md).

## Why

The website sells Loyalty at $45 a month and Church at $70 a month. Corex Admin only knows yearly renewals, so today you would make every monthly invoice by hand.

The website also offers maintenance after a one-time purchase, by the year or by the month. Corex Admin does not make those invoices either.

## What you will see

- **New client:** you choose "pays by the year" or "pays by the month". For a month you type the monthly price and the setup.
- **Extras on the same invoice:** for example an extra branch at $20 a month.
- **Every month:** Admin makes the invoice by itself. If client email is on, it sends it. If not, it waits as a draft and you send it on WhatsApp.
- **Subscriptions page:** who pays by the month, what is paid until when, and who is late.
- **Paying ahead:** one invoice can cover 1, 3, 6 or 12 months.

## The five rules

### 1. When the invoice comes

7 days before the month starts, and due on the first day of that month. The month starts on the day the client went live: live on 12 March means every 12th. A client who starts on the 31st pays on the last day of shorter months.

### 2. The start

The setup is paid before the work begins. The first month is due on the day the system goes live.

### 3. When a client is late

- After 3 days: a reminder.
- After 14 days: a warning on your dashboard that you may pause the client.
- After two unpaid months: no new invoices until you decide.
- Admin never pauses a client by itself. Only you do that.

### 4. When a client wants to stop

They tell you 30 days before. The month that has started is not paid back. This should also stand in the contract.

### 5. Maintenance

The same system makes maintenance invoices for clients who bought once, by the year or by the month. It starts when the free 60-day warranty ends, and only if the client wants it.

## What stays the same

- Yearly clients: their dates, invoices and reminders do not change.
- Invoice numbers, receipts, discounts and payments work as they do now.
- Your prices stay as they are on the website.

## How it is built

1. **Database and rules.** A period (year or month), the extras and the maintenance. Tests for the end of the month, late payments, a cancelled payment, and running the daily check twice.
2. **Screens.** New client, the client's page, Subscriptions, Dashboard and Price list.
3. **Messages and checks.** The invoice and reminder texts, a security check, and the guide.

Each part is tested before the next one. You approve once, here.

### For the developer

- Migration `admin/0019`; files 0001 to 0018 stay as they are, and existing rows become `period = 'year'`.
- Today `next_renewal_on` moves only when a renewal is paid (PAY-06). For a monthly client it moves when the invoice for that period is made, otherwise one unpaid month would stop all later invoices. Yearly keeps PAY-06.
- Every period start is counted from `starts_on` (start + n months), never from the previous date, so the 31st does not slide to the 28th for good.
- The unique index on contract and `renewal_for` already prevents two invoices for one period.
- A voided invoice opens its period again; a voided payment only reopens the invoice.
- The two-unpaid-months stop counts sent, unpaid invoices of that contract.
