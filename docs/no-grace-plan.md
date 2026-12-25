# When a subscription ends: the plan

**Status:** approved by you on 25 December 2026 with two changes, and built. The rules with their numbers: section 9.8 of [SPEC-ADMIN.md](SPEC-ADMIN.md). How to use it: section 7 of [admin-guide.md](admin-guide.md).

**Your two changes:**

- The notices are 30 days, 7 days and 1 day before.
- Every system, not only hospitals, can be looked at and exported for 30 days after the last day. Nothing new can be added. Then it is closed.

Below is the plan as you read it. Where it differs from your two changes, your changes count.

## Your rule

- The client is told 30 days before the subscription ends.
- On the last day, if it is not paid, the system goes down.
- There is no grace period, for yearly and for monthly clients.

## What the client sees

### Paying by the year

- **30 days before the end:** the invoice, and a message with the exact last day.
- **14, 7, 3 and 1 day before:** a short reminder.
- **Inside their system:** a line at the top with the last day, from 30 days before. Only their Admin sees it. In the last 3 days all staff see it.
- **The day after the last paid day:** the system is down, from midnight.

### Paying by the month

A month is itself about 30 days, so the notice works a little differently.

- **Every receipt says "paid until 11 February".** That is the 30-day notice.
- **7 days before the end:** the invoice for the next month.
- **3 days and 1 day before:** a reminder.
- **The day after the last paid day:** the system is down, the same as for yearly clients.

### When it is down

- Every page shows one calm screen: the system is paused, how to pay, and the Corex WhatsApp number.
- Nothing is deleted. Work saved on a phone without internet stays on that phone and is sent when the system is back.
- You record the payment in Corex Admin and the system comes back by itself within minutes.
- After 90 days down, you may delete the data, but only after a written notice. Your Terms already say this.

## What you see in Corex Admin

- **Ending soon:** who ends in 30, 7 and 1 day, and who is down.
- **A message on your phone and dashboard the day before** a client goes down, so you can check whether the money already came in.
- **"Give more days":** only you can use it, with a reason, and it stays in the activity log. It is for one case: the client has paid, but the bank or mobile money has not confirmed it yet.
- "Late", "grace period" and "you may pause this client" disappear.

## What never goes down

- **Handover clients.** They bought the software. If their maintenance ends, only the support and updates stop.
- **The demos, your website and Corex Admin.**

## Three things I advise

### 1. Hospitals: keep old patient records readable

If a hospital goes down at midnight, a doctor cannot see a patient's allergies or medicines. Someone could be harmed, and Corex would be blamed.

My advice: for Hospital & Clinic only, doctors, nurses and the lab can still open and print existing patient records. Nothing new can be saved, and booking, payments and reports are closed. The hospital still has every reason to pay the same day.

### 2. Clients who already signed

If a client signed when the Terms promised 30 days of grace, keep that promise until their next renewal. The new rule counts from then. New clients get it from the first day.

### 3. Your payment day

Your office is closed on Sunday. If a client pays on Saturday evening, their system could go down before you record it. The warning the day before, and "Give more days", are there for this.

## What changes on the website

The website promises the old rule in two places. They change on the same day the new rule goes live, not before.

- **Terms, "Managed plan renewals":** "We tell you 30 days before your subscription ends. If it is not paid by the last day, the system is paused until payment. Your data is kept safe, and you can ask us for a full export."
- **Pricing, "What happens if we do not renew the managed plan?":** "We remind you from 30 days before the end. If the renewal is not paid by the last day, the system is paused until payment. Your data is kept, and you can ask for an export."

Your contracts should say the same. Ask a lawyer to read that part once.

## How it is built

1. **Rules in the Corex Admin database**, with tests: the last paid day, the reminder days, giving more days, a payment that is cancelled again.
2. **The switch in each system.** Every client's system knows its own last paid day and closes by itself on that day. It does not wait for a daily job, because those often run hours late.
3. **The screens:** the closed page, the line at the top, hospital reading only, and the Admin pages.
4. **Messages, Terms, Pricing, guide and a security check.** Then one release together with monthly billing.

### For the developer

- `admin/0019` is not merged and not applied anywhere. The new rules go in `admin/0020` so a pushed migration is never edited: `grace`, `pause_flag` and the two-unpaid-months stop go; the reminder stages become 30, 14, 7, 3, 1 (year) and 7, 3, 1 (month).
- Corex Admin signs a short statement per deployment (deployment id, paid until, mode `open`, `read_only_after` or `never_ends`). The product stores the last valid statement and refreshes it hourly and when the closed page is opened. The product holds only the public key.
- If Corex Admin cannot be reached, the last known day still counts. If it passes while Admin is unreachable, the system stays open until Admin answers: a fault at Corex must never close a client who paid. This state raises an alert in Corex Admin.
- A client cannot change the day: it is not in a table their Admin may write. Without the setting (demos, development) the check is off, and the go-live checklist has a step that proves it is on.
- The check sits in `packages/product` (session, `runAction`, offline sync, exports), so no product can forget it. Public pages (booking, QR joining, member pages) use the same check.
- Existing contracts: `ends_rule_from` per subscription, so older clients keep their terms until the next renewal.
- Clients whose website Corex hosts: the same check where the site comes from this repository. Others are paused by hand in Vercel, with a task in Corex Admin.
