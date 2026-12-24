# Audit of Corex Hospital & Clinic (blocks H1 to H12)

Date: 24 December 2026. Scope: everything the hospital upgrade added: features to choose, front desk, money, lab, treatment plans, online booking and messages, wards, pharmacy, dashboards and reports, the public demo, and what changed on the website and in Corex Admin. Only critical or important items are listed.

## Result

No critical defects. No way was found for a stranger, or for a member of staff in the wrong role, to read a patient's medical details. One important and two minor weak points were found and fixed, and one fault on the screen. Outside packages: `pnpm audit` lists nothing.

## Fixed during this audit

Items 1 and 3 are in `packages/db/clinic/migrations/0013_list_prices.sql`, each with a test. Item 2 is in `apps/clinic/lib/offline-pages.ts`.

1. **A cashier could put a service on a bill for less** (important, money). The app always takes the price from the price list, but the database did not insist. Past the app, a cashier with technical skill could write a line with any price, or "0.01" of a service: a discount without the Admin. Now the database sets the price itself, takes whole numbers only, and a line cannot be changed afterwards.
2. **Some medical pages stayed on the device until sign-out** (important, privacy). To work without internet, the app keeps pages that were opened. Visits and patient records were left out on purpose, but the newer pages for wards, lab, pharmacy and plans were not. Now it is the other way round: only the front desk, the patient search and the empty registration form are kept, so a page added later is safe by itself.
3. **A bill could be given an old date** (minor, money). Past the app, a cashier could start a bill with a date in the past, so that it was missing from today's report. Now the date is the day the bill is made final, and it keeps the name of who started it.
4. **Long names covered the patient number** (screen). On a laptop a name over two lines lay over the number below it. The same fault was fixed in School, Loyalty and Church.

## What was checked, and held

- **Who may do what.** A script called every database function as each of the seven roles and as a stranger, all undone. Strangers get nothing. The Lab sees tests, never notes. The Pharmacist sees prescriptions and allergies, never the diagnosis. The cashier sees services and prices, never the reason. The Admin sees numbers and money, never who was treated for what.
- **Every page and every button** checks the role again on the server, and the database checks it once more. No table can be read or written without a rule.
- **Features.** Work with a feature that was not bought, or is switched off, cannot be started, also past the app. Work that was already started can be finished. Only Corex decides what was bought.
- **Money.** Bills are never deleted. A refund needs a second person, who did not take the money either. Two cashiers cannot take more than the bill together. A payment sent twice counts once. US and Liberian dollars are never added together.
- **Stock and beds.** Two people cannot give out the same last box or the same bed. A medicine past its date cannot be given.
- **Lab results** are never changed, only corrected with a reason, and the doctor sees both.
- **Online booking.** The pages answer the same for known and unknown people. The phone keeps a long random secret and the database only a fingerprint of it, so a booking number alone opens nothing. A booking waits apart from the patient records until reception has checked it.
- **Messages** name the center and the time, never the reason or the doctor. They are written down before they are sent, so nobody gets one twice.
- **Files.** A lab file opens only for those who may see that result, with a link that ends after ten minutes.
- **The daily job for text messages** does nothing without its own secret.
- **The demo** sends no messages, and its accounts cannot change settings or people.

## Known limits

- **The Admin decides who has an account,** so they could give themselves the role of a doctor. The activity log shows it.
- **Opening a record is written down for visits, patients, ward stays and lab results,** but not for the pharmacy's list of the day or a treatment plan.
- **A cashier can cancel a bill nobody has paid on.** A cashier who takes cash and cancels the bill is found only by asking the patient or by reading the staff activity, where each cancelled bill is listed with its reason.
- **Anybody can book with somebody else's phone number.** With SMS on, that person gets one reminder. Each internet address can book 60 times a day, and one day sends 200 texts at most.
- **The system does not check doses or whether medicines fit together.** The pages and the website say so.
- **Medicines given on the ward need a connection,** because two nurses without one could give the same dose.
- **Coverage.** Database rules, server actions and downloads were read and attacked. Layout and texts were covered by tests. The camera for patient cards was not tested on a real phone: that is on the owner's list.
