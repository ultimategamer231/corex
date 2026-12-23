# Hospital and clinic upgrade

What we want to achieve, what the owner decided, and where we stand. Last updated: 23 December 2026.

## Where we stand

1. Compare the owner's document with our system: done (23 December 2026).
2. Owner's decisions: done, all six recommendations accepted (23 December 2026).
3. Mock-ups, 14 screens: made (23 December 2026), waiting for the owner.
4. Name on the website: suggested, waiting for the owner.
5. Detailed plan, build, security audit: next, in that order.

This work starts after the 24 December release and is not part of it.

## What the owner decided (23 December 2026)

1. **Booking deposits:** the patient sends mobile money and types the reference; the cashier checks it before it counts. No card payment online.
2. **Consultation fee first:** a setting each center can turn on. An emergency never waits for payment.
3. **Treatment prices:** they come from the price list. Only the Admin gives a discount.
4. **Lab tests:** included, with a new Lab role.
5. **Pharmacy stock and admitted patients (beds):** later, each as its own project.
6. **The demo** stays a general medical center, with dental and physiotherapy to show treatment plans.

## What we add

- [ ] Online booking from a phone; a new patient has a temporary record until reception checks it.
- [ ] Reception sends a patient to a doctor and sees how busy each one is; the doctor accepts or declines.
- [ ] Treatment plans: sessions, the patient's answer, payment at once, per session or in parts.
- [ ] A warning before a patient leaves with a paid service that is not done.
- [ ] Refunds: the cashier asks, the Admin approves. Today the cashier can void a payment alone.
- [ ] Lab tests: request, result, correction next to the result.
- [ ] Printable patient card with a QR code (only the patient number), and a printed prescription.
- [ ] Referral to another doctor or department, with notes.
- [ ] Product sales with their own receipt, no stock counting.
- [ ] One payment split across cash and mobile money.
- [ ] Dashboards by day, week and month, in the look of the School demo.
- [ ] WhatsApp reminders for appointments.
- [ ] Fix: a signed note can be corrected after the visit is closed. The database allows it; the screen has no button.

## Who sees what

Unchanged: only doctors read notes, and the Admin, Receptionist and Cashier never see notes or vital signs. New: the lab sees the test, the patient's name, age and sex, not the notes. Reception and the cashier see the name and price of a treatment, not the reason for it.
