# Public demos

The College, High School, Clinic, Finance, Loyalty, Church and Hotel demos (SPEC.md 11) are the School, Clinic, Finance, Loyalty, Church and Hotel apps with `DEMO_MODE=true`, each on its own schema in one Supabase project reserved for demos.

| Demo        | Subdomain                    | Schema            | App env                                                                         |
| ----------- | ---------------------------- | ----------------- | ------------------------------------------------------------------------------- |
| College     | `demo-college.<root domain>` | `demo_college`    | `EDITION=college`, `DEMO_MODE=true`, `NEXT_PUBLIC_DB_SCHEMA=demo_college`       |
| High School | `demo-school.<root domain>`  | `demo_highschool` | `EDITION=highschool`, `DEMO_MODE=true`, `NEXT_PUBLIC_DB_SCHEMA=demo_highschool` |
| Clinic      | `demo-clinic.<root domain>`  | `demo_clinic`     | `apps/clinic`, `DEMO_MODE=true`, `NEXT_PUBLIC_DB_SCHEMA=demo_clinic`            |
| Finance     | `demo-finance.<root domain>` | `demo_finance`    | `apps/finance`, `DEMO_MODE=true`, `NEXT_PUBLIC_DB_SCHEMA=demo_finance`          |
| Loyalty     | `demo-loyalty.<root domain>` | `demo_loyalty`    | `apps/loyalty`, `DEMO_MODE=true`, `NEXT_PUBLIC_DB_SCHEMA=demo_loyalty`          |
| Church      | `demo-church.<root domain>`  | `demo_church`     | `apps/church`, `DEMO_MODE=true`, `NEXT_PUBLIC_DB_SCHEMA=demo_church`            |
| Hotel       | `demo-hotel.<root domain>`   | `demo_hotel`      | `apps/hotel`, `DEMO_MODE=true`, `NEXT_PUBLIC_DB_SCHEMA=demo_hotel`              |

Sign-ins (password `Demo@2026`) are listed in `packages/core/src/demo.ts`; the demo login page and the role switcher use this list.

## Try it locally

```bash
pnpm db:local:start
pnpm demo:seed --demo college            # or highschool, clinic, finance, loyalty, church or hotel; seconds (clinic and hotel about 20)
node scripts/school-env.mjs --schema demo_college
DEMO_MODE=true pnpm --filter @corex/school dev
```

Open <http://localhost:3001/login> and pick a role. Running the seed again resets the demo.

## What demo mode changes

- A banner on every screen: "Demo with sample data", **Take the tour**, the role switcher and **Get this system** (website quote page, product prefilled).
- One click on a role signs in, and the switcher changes role on any page. Both accept only the accounts in `packages/core/src/demo.ts` and never exist for real clients. Signing out ends only that visitor's session, because all visitors share the same accounts.
- A guided tour per role (`packages/core/src/demo-tours.ts`), offered on the first visit. A stop's page must be in the role's menu; the tests check this.
- Settings, users, roles and sign-in creation are read-only (hidden in the app, rejected by the app server and by the database). Password reset and change are off, so no email is sent. Finance categories and exchange rates stay editable, like any visitor record.
- Uploads are limited to 1 MB and exports to 200 rows (Clinic and Finance reports say so and refuse longer exports).
- Seeded records are marked `is_seed`. Visitors can view them and move them through workflows (approve a submitted plan, record a payment), but cannot edit, delete, void, correct or reopen them. Their own new records work normally until the reset. In the Clinic demo visitors can check in sample appointments, open visits from the queue and take payments on sample bills, but cannot cancel, reschedule or edit sample records; they book and register their own to try those.
- Rate limits: 40 sign-ins and role changes per IP per 15 minutes, 60 writes per user per minute.
- The demo database layer ignores Auth API changes to a demo account's password, email or phone, so the published password keeps working.

The demo layer is `packages/db/demo/migrations`, applied only by `pnpm demo:seed`, after the product's migrations.

## The Hospital & Clinic demo

Corex Medical Center: its own layer, `packages/db/clinic-demo/migrations`, also comes after the shared one. A phone number typed on the booking page is replaced with a made-up one, unless it belongs to a sample patient, and the birth date is not kept. Visitors cannot change what the booking page offers. The sample wards (`packages/db/src/demo/clinic-wards.ts`) have 24 beds: 15 in use, 2 being cleaned, 2 patients waiting. Visitors give beds, move patients and mark beds clean, but cannot change the wards. The medicine charts, notes and summaries of the wards are in `packages/db/src/demo/clinic-ward-care.ts`: every dose up to the reset is ticked, most beds stay calm during the day, and W1, W4, C1 and M4 have something due every few hours for a visitor to tick.

The pharmacy (`packages/db/src/demo/clinic-pharmacy.ts`) has 33 medicines with a month of deliveries, hand-outs and counts that add up to what is on the shelf: some to order, some that end soon, one past its date, one without a price. Today one patient has paid and waits, one pays first and the others are new. Visitors give medicines out, take deliveries in, count and add their own medicines, but cannot rename the sample ones or change a price that is set.

The Patient has no sign-in: choosing that role opens the booking page, as on a patient's own phone, with a short tour. A booking made there waits for the Receptionist, and its deposit for the Cashier.

The staff activity (`packages/db/src/demo/clinic-activity.ts`) is made from the sample records after every reset, so the Admin finds the last days with names and times.

## The Loyalty demo

Corex Restaurant and Bar: 240 sample guests, 11 tables, 20 dishes. Its own layer, `packages/db/loyalty-demo/migrations`, comes after the shared one.

- **Guest** has no sign-in. One click gives the browser a new guest with three stamps (`demo_visitor`), and the same guest comes back until four hours have passed. `apps/loyalty/lib/demo-guest.ts` is the only code that calls these functions.
- **Next visit** (on the guest's card and the waiter's page) moves this visitor's own guest one day on, because a real card takes weeks. Sample guests cannot be moved.
- **Phone numbers typed by visitors are never stored.** The database puts a made-up number (`+231 00...`) in their place, the same one each time, so finding a guest by number still works.
- **Sample guests** can get stamps, but their names cannot be changed and they cannot be deleted. A dish marked as sold out comes back after half an hour, with the next new guest.
- **Presenter mode** (`/presenter`, from the sign-in page) shows the guest's phone and the staff screen side by side in five steps, with a QR code for people in the room. It uses the owner's demo sign-in.
- Messages open nothing, no SMS is sent, and the assistant is always the built-in one.

## The Church demo

Corex Community Church: one church, 486 members, nine departments, a year of services with counted offerings, a pledge campaign, expenses, follow-up, events, messages and certificates. `packages/db/src/demo/church.ts` writes it relative to the day of the reset. Its own layer, `packages/db/church-demo/migrations`, comes after the shared one.

- **Member** has no sign-in. One click opens the page of a sample member, Grace Toe (`CCC-0214`), in this browser, with giving open (`demo_member`). All visitors see the same member. A visitor's phone is forgotten after four hours, and a payment they wrote down after two hours when the treasurer did not check it. `apps/church/lib/demo-member.ts` is the only code that calls this function.
- **Work on sample records goes on:** approve an expense, check a payment, sign a certificate, follow somebody up. Their names, amounts and dates cannot be changed, and they cannot be cancelled, corrected or erased.
- **Phone numbers typed by visitors are never stored,** as in the Loyalty demo. Sample numbers cannot be called, and WhatsApp does not open for them.
- Nobody is checked in to a service of today or later, so the usher can start. Days without a service get a "Prayer hour".

## The Hotel demo

Corex Guesthouse: 24 rooms on three floors (the top one under repair), eleven weeks of guests, bills and closed days, a full weekend with a wedding in the hall, one company and a bill nobody paid. `packages/db/src/demo/hotel.ts` writes no table directly: it moves the hotel's clock and calls the same functions as the pages, as the sample staff, in one transaction of about 20 seconds. The last day and a half are played with the activity log on, so the Owner sees who did what. Its own layer, `packages/db/hotel-demo/migrations`, comes after the shared one.

- **Guest** has no sign-in: choosing that role opens the booking page, as on a guest's own phone. A booking made there waits at the Front desk, and its deposit for the Manager.
- **Work on sample bookings goes on:** check in and out, move, take money, approve, close the day. Their names, notes and prices stay, and they cannot be cancelled. A sample booking whose time to pay is over ends by itself, as in every hotel.
- **Rooms, prices, rules, message texts and computers stay as they are.** The exchange rate can be changed between 150 and 250.
- **Phone numbers, e-mails and ID numbers typed by visitors are never stored.** No sample number can be called, and WhatsApp does not open.

## Going live (waiting on the owner)

1. **Supabase project for demos.** Create it (it never holds client data). In Authentication settings: turn off public sign-ups and leave email sending off (no SMTP). Expose `demo_college`, `demo_highschool`, `demo_clinic`, `demo_finance`, `demo_loyalty`, `demo_church` and `demo_hotel` under API settings after the first seed, never before: a name on that list without its schema stops the API of the whole project, so every demo. Storage needs private buckets named `demo_finance` and `demo_church` (receipt photos) and `demo_clinic` (patient files).
2. **Secrets.** In the GitHub repository secrets add `DATABASE_URL_DEMO` (the Session pooler connection string: GitHub runners cannot reach the IPv6-only direct connection), `SUPABASE_URL_DEMO` and `SUPABASE_SERVICE_ROLE_KEY_DEMO`. Run the **Demo reset** workflow once by hand to seed both demos.
3. **Vercel.** Two projects from `apps/school` (College, High School), one from `apps/clinic`, one from `apps/finance`, one from `apps/loyalty`, one from `apps/church` and one from `apps/hotel`, with the env above plus `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only; used for the sign-in rate limit), `NEXT_PUBLIC_STORAGE_BUCKET` (the schema name), `NEXT_PUBLIC_ROOT_DOMAIN` and `APP_URL`. Add the subdomains.
4. **Website.** Set `NEXT_PUBLIC_ROOT_DOMAIN` on the website deployment; its demo buttons then point at the subdomains.

**The domain is `corexlr.com`** (bought 2026-11-11): the demos are at `demo-college.corexlr.com`, `demo-school.corexlr.com`, `demo-clinic.corexlr.com` and `demo-finance.corexlr.com`, with `NEXT_PUBLIC_ROOT_DOMAIN=corexlr.com` on the website and the demos, and no `NEXT_PUBLIC_DEMO_HOST_PATTERN`. Step by step: `docs/go-live.md`. (Without a domain, the pattern `corex-{subdomain}.vercel.app` on the website points the demo links at the Vercel addresses instead.)

## Nightly reset

`.github/workflows/demo-reset.yml` runs at 02:00 Africa/Monrovia (UTC) and on demand. For each demo it creates any missing sign-ins, sets the published password, applies pending migrations and the demo layer, then empties and reseeds every table in one transaction, so visitors keep the old data until the new data is complete. The nightly connection also keeps the Supabase project active, and so does each demo's daily Vercel cron to `/api/keepalive` (`vercel.json`), which reads one row even if GitHub's schedules stop. Until the secrets exist the job passes with a notice.

A failed run leaves yesterday's data in place. GitHub emails the workflow owner about failed scheduled runs; a team email notice will be added with the email provider. During the few seconds of a reset, sign-ins to the demos wait for it to finish.
