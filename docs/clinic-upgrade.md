# Hospital and clinic upgrade

What we want to achieve, what the owner decided, and where we stand. Last updated: 24 December 2026.

## Where we stand

1. Compare the owner's document with our system: done (23 December 2026).
2. Owner's decisions: done, all six recommendations accepted (23 December 2026).
3. Mock-ups: 14 screens approved (24 December 2026). Five more made after that: bed board, a patient in the ward, going home, pharmacy, choosing the features.
4. Name on the website: Hospital & Clinic Management (M-22).
5. Detailed plan: [clinic-plan.md](clinic-plan.md), blocks H1 to H13.
6. Build: blocks H1 to H8 done (24 December 2026), H9 is next. The security audit comes last (H13).

This work is on its own branch, `claude/hospital`, and is not part of the 24 December release.

## What the owner decided (23 December 2026)

1. **Booking deposits:** the patient sends mobile money and types the reference; the cashier checks it before it counts. No card payment online.
2. **Consultation fee first:** a setting each center can turn on. An emergency never waits for payment.
3. **Treatment prices:** they come from the price list. Only the Admin gives a discount.
4. **Lab tests:** included, with a new Lab role.
5. **Beds and wards:** included (24 December; before, this was for later). Pharmacy stock comes with it (M-24).
6. **The demo** stays a general medical center, with dental and physiotherapy to show treatment plans.
7. **Every client chooses their features** (24 December). The more there is to choose from, the better.

## What we add

- [x] Online booking from a phone; a new patient has a temporary record until reception checks it.
- [x] Reception sends a patient to a doctor and sees how busy each one is; the doctor accepts or declines.
- [x] Treatment plans: sessions, the patient's answer, payment at once, per session or in parts.
- [x] A warning before a patient leaves with a paid service that is not done.
- [x] Refunds: the cashier asks, the Admin approves. Before, the cashier could void a payment alone.
- [x] Lab tests: request, result, correction next to the result.
- [x] Printable patient card with a QR code (only the patient number).
- [x] A printed prescription.
- [x] Referral to another doctor or department, with notes.
- [x] Product sales with their own receipt, no stock counting.
- [x] One payment split across cash and mobile money.
- [x] Dashboards by day, week and month, in the look of the School demo, a report for each part of the work, and a page where the Admin sees who did what.
- [x] WhatsApp reminders for appointments, SMS as an extra.
- [x] Fix: a signed note can be corrected after the visit is closed.
- [x] Feature switches for each client.
- [x] Wards and beds: bed board, admitting, moving, medicines given, ward notes, handing over, going home, nights on the bill.
- [x] Pharmacy stock: deliveries, dates, giving out, counting, and a Pharmacist role.

## Who sees what

Unchanged: only doctors read notes, and the Admin, Receptionist and Cashier never see notes or vital signs. New: the lab sees the test, the patient's name, age and sex, not the notes. Reception and the cashier see the name and price of a treatment, not the reason for it.
