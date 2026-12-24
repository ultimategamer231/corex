# Hospital & Clinic Management: the plan

How the clinic system grows into one for clinics, medical centers and hospitals, block by block. What the owner decided is in [clinic-upgrade.md](clinic-upgrade.md); the screens are the approved mock-ups.

## How it works

1. A patient books from a phone, or walks in. Reception finds them by name, phone or the code on their card.
2. The nurse takes the vital signs. Reception sends the patient to a doctor who has time, and the doctor accepts.
3. The doctor writes the notes, asks for lab tests, writes the prescription and, for longer care, makes a treatment plan.
4. The lab enters the result and the doctor sees it during the visit. The pharmacist gives out the medicine and the stock goes down.
5. A patient who must stay gets a bed. Nurses follow the doctor's instructions, tick off every medicine and hand over to the next shift.
6. The cashier takes the money: cash and mobile money on one receipt, at once or in parts. Refunds need the Admin.
7. Before anybody leaves, the system warns if something paid for was not done.

## Every client chooses their features

**Always included:** patient records, front desk and queue, appointments, visits and notes, prescriptions, referrals, bills, receipts and refunds, reports, working without internet.

**Can be chosen:**

- Online booking
- Booking deposit (needs online booking)
- Patient cards
- WhatsApp reminders
- SMS messages (needs an SMS account)
- Lab tests
- Treatment plans
- Wards and beds
- Pharmacy stock
- Product sales
- Consultation fee first

How it behaves:

- **Corex** sets what a client has bought. The client cannot add a feature alone; the screen shows "Ask Corex".
- **The client's Admin** can switch a bought feature off and on in Settings.
- Off means hidden for everyone and refused behind the screens too. Nothing is deleted, and old records can still be read.
- A feature with open work cannot be switched off by mistake: wards with a patient in a bed, or a test that is paid and not done. The screen says what is still open.
- Prices for the features are the owner's decision.

## Who can do what

**Admin**

- Settings, features, price list, wards, users, reports
- Approves refunds and discounts
- Sees no notes, vital signs, results, diagnoses or medicines of a patient

**Doctor**

- Their own patients, visits, notes, tests, prescriptions, plans, admitting and sending home
- Takes no money

**Nurse**

- Vital signs, the bed board, medicines given, ward notes
- Sees the doctor's instructions for patients in a bed, not the visit notes

**Receptionist**

- Patients, bookings, the queue, sending to a doctor, giving a bed
- Sees names and beds, not why somebody is here

**Lab** (new)

- Tests that were asked for, and results
- Sees the patient's name, age and sex, not the notes

**Pharmacist** (new)

- Prescriptions to give out, deliveries, counting
- Sees allergies and the prescription, not the notes

**Cashier**

- Bills, payments, deposits to check, product sales, asking for a refund
- Sees the name and price of a service, not the reason or the result

**Patient**

- Books a visit from a phone and sees that booking only. Health details are never shown online.

One person can hold more than one role. The rules about two people still count people, not roles.

## Rules the system must keep

Rules CLN-01 to CLN-08 stay as they are. Each new rule gets a test with its number.

**Features**

- **CLN-09** A feature the client has not bought, or has switched off, cannot be used from any screen or behind it. Old records stay readable for whoever could read them.

**Patients and visits**

- **CLN-10** A booking from a phone never opens, shows or changes an existing record. It waits as a temporary one until reception checks who it is.
- **CLN-11** The booking page never says whether a phone number or a name is already known.
- **CLN-12** Two people can never get the same time with the same doctor, also when both book online at the same second.
- **CLN-13** The code on a patient card opens nothing without signing in, and the card shows no health details.
- **CLN-14** A patient sent to a doctor stays visible in the queue until a doctor accepts. After a "no", reception sees it at once.
- **CLN-15** An emergency never waits for payment, whatever is switched on. Who marked it as an emergency is recorded.
- **CLN-16** A signed note can be corrected after the visit, by a doctor, as a new version next to the old one.

**Lab and treatment**

- **CLN-17** A result that was sent is never changed. A correction is added next to it, and the doctor is told.
- **CLN-18** Only the doctors and the lab see results. The nurse sees them for a patient in a bed.
- **CLN-19** A treatment plan is billed only after the patient says yes. The price is the one on the day of the offer.
- **CLN-20** A service that is paid and not done gives a warning before the visit is finished.

**Wards**

- **CLN-21** One bed holds one patient, and one patient has one bed, also when two people choose at the same second.
- **CLN-22** Every medicine in the ward is ticked "given" or "not given" with a reason, a name and a time. It cannot be ticked twice or changed later; a mistake gets a correction.
- **CLN-23** Every move between beds stays in the history. A bed is free again only after somebody says it is clean.
- **CLN-24** Each night is charged once, at the price of the ward the patient slept in. A stay of a few hours counts as one night, unless the center sets it differently.
- **CLN-25** An open bill never stops a patient from leaving. The system shows it and does not block.

**Medicine stock**

- **CLN-26** Stock changes only by a delivery, a medicine given out or a count, and never goes below zero. A count that differs needs a reason, and the Admin sees it.
- **CLN-27** Medicine past its date cannot be given out. The batch that ends first is used first.
- **CLN-28** An allergy is shown in red to the doctor, nurse and pharmacist before every medicine step.

**Money**

- **CLN-29** Liberian and US dollars are never added together or converted.
- **CLN-30** Money is given back only after a different person approves it. A cashier cannot cancel a payment alone.
- **CLN-31** A mobile money deposit counts only after the cashier has checked it, and each reference counts once.
- **CLN-32** Prices come from the price list. Only the Admin gives a discount, and the bill shows it.
- **CLN-33** A payment made in cash and mobile money together is saved whole or not at all, on one receipt.

## The blocks

Each block ends with tests, a check for faults and a push. The database rules come first in each block, then the screens.

- [x] **H1. Foundation:** the feature switches, the Lab and Pharmacist roles, the new menu and look, the missing "correct a note" button, the name inside the app
- [x] **H2. Front desk:** send to a doctor, accept or say no, how busy each doctor is, referrals, emergencies, consultation fee first, patient cards and scanning
- [x] **H3. Money:** refunds with approval, payment in several ways, discounts, product sales, the "paid but not done" warning
- [x] **H4. Lab:** the test list with normal values, asking, results, corrections, printing
- [x] **H5. Prescriptions and treatment plans:** medicines as a list, the printed prescription, plans with sessions, paying in parts
- [x] **H6. Online booking:** the patient's pages, deposits, temporary records, WhatsApp and SMS reminders
- [x] **H7. Wards:** wards and beds, admitting, the bed board, moving, cleaning, nights on the bill, deposits
- [x] **H8. Ward care:** the medicine chart, vital signs on time, ward notes, handing over, going home, the summary for the patient, the form for leaving against advice
- [x] **H9. Pharmacy stock:** medicines, deliveries, dates, giving out, ward rounds, counting, what to order
- [x] **H10. Dashboards and reports:** one for each role, by day, week and month; all reports as PDF and Excel
- [x] **H11. The demo:** 24 beds with patients, lab, pharmacy, plans and bookings in the sample data; eight people to try; tours
- [x] **H12. Website and Corex Admin:** the new name, product page, the list of features to choose from, quote form
- [x] **H13. Security audit** of everything above, with fixes
- [ ] **Last. The owner's part:** try each role, set the prices

The live demo changes once, after H13. Until then the present Clinic demo stays as it is.

## Not in this version

- **Medical advice.** The system does not check doses or whether two medicines fit together. The doctor decides.
- Operating rooms, blood bank, X-ray pictures from a machine, and a birth chart. A newborn gets their own record and a cot as a bed.
- Claims to insurance companies. A bill can name the insurance or company that pays, as today.
- Video visits, taking payments online, and results on the patient's phone.
- Stock in more than one pharmacy, and ordering from a supplier.
- Joining two records of the same patient. They are marked, as today.
- More than one location with separate patients.

## For developers

- **SPEC.md:** Section 13 lists lab orders, wards, pharmacy stock and SMS/WhatsApp as not in the MVP. The owner's decisions of 23 and 24 December 2026 replace that for these four. The rest of the Clinic line still stands.
- **Migrations:** `packages/db/clinic/migrations` from `0003`. Core tables and core files do not change. Where a shared rule must be stricter here (for example `void_payment`), the clinic migration replaces the function in its own schema, as it already does for `billing_roles`.
- **Features:** a table `features (id, bought, enabled, needs)`. `bought` is changed by the service role only, with `pnpm clinic:features`, `enabled` by the Admin through a function that also checks for open work and for what a feature needs. `feature_on(id)` is called by every function and insert policy of an optional part. Read policies do not call it, so old records stay readable. Existing clients start with none of the new ones bought.
- **Writes:** new tables are written only through functions (`security definer`, empty `search_path`, role and feature checked inside).
- **Charges:** a `charges` table holds what was ordered (service, visit or admission, price copied on that day, done or not). The cashier makes a bill from open charges. This gives "paid but not done", nights and plans one mechanism.
- **Money paid early:** booking and admission deposits are kept apart from bills in their own table and used on a bill later, because the shared `record_payment` accepts only an issued bill.
- **Nights:** a function adds missing nights for an admission, unique on admission and date, so it can run any number of times. It runs when the bill or the bed board opens; no timer needed.
- **One patient, one bed:** partial unique indexes on open bed stays, for the bed and for the admission.
- **Prescriptions:** rows of their own, linked to the note. `prescriptions_text` stays for old notes. The pharmacist and ward nurses read these rows, never `clinical_notes`.
- **Activity log:** `enable_audit` on every new table. `audit_row_visible` must also hide results, prescriptions, medicines given, ward notes and summaries from the Admin, otherwise the log would undo CLN-01.
- **Opening a record** writes a `view` row, as now (CLN-02), also for results and the ward page.
- **Online booking:** public pages call service-role functions with a limit on tries for each address; the answers are the same for known and unknown people (CLN-11). A booking is opened again with a hashed secret in a cookie, as guests in Loyalty.
- **Offline:** registration and vital signs stay as they are. Medicines given are not offline in this version, because two nurses could tick the same one.
- **Shared parts:** camera scanner, QR codes, SMS and phone secrets from `packages/product`; deposits follow the School's "wait for a check" payments.
- **Lists** that can pass 1,000 rows use `selectAll` with a unique order.
