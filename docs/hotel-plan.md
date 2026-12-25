# Corex Hotel: the plan

How the hotel product is built, block by block. Sold as **Hotel & Guesthouse Management**, for independent hotels, guesthouses, lodges and serviced apartments with about 5 to 60 rooms. The screens are the approved mock-ups.

Status: approved by the owner on 25 December 2026. Built block by block on the branch `claude/hotel`; finished blocks are ticked below.

## On one page

**What it does.** The hotel knows which rooms are free, who owes what, and how much cash there should be, today and from anywhere.

**One room, one night, one guest.** The database holds one line for each room and each night, and it cannot hold two. It does not matter who presses first, on which phone, or whether a screen has a fault.

**Money.** One currency for each bill. Nothing is deleted. The cash is counted before the system shows what should be there, and somebody else closes the day. Whoever asks for money back cannot approve it.

**Without internet.** The front desk goes on: check-in, walk-ins, payments with receipts, extras, check-out and counting the cash. Rooms stay safe, because the front desk computer may only use rooms the database has kept for it.

**People.** Owner, Manager, Front desk, Housekeeper, Restaurant, and the guest on their own phone. Each one sees only what the work needs.

**A hotel chooses** the booking page, deposits, restaurant and bar, company accounts, halls and events, repairs, lost and found, and messages.

**Fifteen blocks.** Each ends with tests and a push. The last three are the demo, the website with Corex Admin, and the security audit. Prices are asked for in block H14, not before.

## How a stay works

1. A guest books by phone, by WhatsApp, on the hotel's booking page, or walks in.
2. The front desk sees what is free. The booking takes a real room for every night at once, and the price is fixed. A deposit can be asked for.
3. On the day, the guest is checked in to a clean room.
4. Every night goes on the bill by itself. Food, drinks, laundry and other extras are added.
5. The guest pays in cash, by mobile money or bank, at once or in parts, in US or Liberian dollars.
6. At departure the bill is settled, the room becomes "to clean", and the housekeeper sees it on a phone.
7. In the evening the cash is counted and compared, and the Manager closes the day.

## When does a night count

These were approved with the mock-up. The hotel can change the times under Settings.

- **The hotel's day** runs from 06:00 to 06:00. A guest who arrives at 03:00 pays for the night that is ending.
- **The first night** goes on the bill at check-in. The next ones are added by themselves.
- **Check-out** is until 12:00. Until 18:00 costs half a night, later a full night.
- **A guest who does not leave** is never charged in silence. The board shows it, and the front desk chooses: check out, late check-out, or one more night if the room is free.
- **Day use** is up to 6 hours at a price of its own. The room stays blocked for that night until it is clean and somebody frees it.
- **Cancelling** is free until 2 days before arrival. Later, or when the guest does not come, the deposit is kept. The Manager or Owner can decide otherwise, and giving money back needs a second person.
- **The deposit** is the first night.

## Who can do what

**Owner**

- Everything: prices, seasons, settings, users, limits, all reports, the activity log
- Approves expenses and refunds, but never their own

**Manager**

- The daily work of the front desk, and closing the day
- Discounts and expenses up to the limits the Owner sets, refunds somebody else asked for
- Sets the exchange rate of the day, lets a guest leave with an open bill and writes why
- Company accounts, halls, repairs and reports
- Cannot change prices, users, limits or features

**Front desk**

- Bookings, guests, check-in, moving rooms, check-out, payments, extras, halls, messages
- Small discounts up to the Owner's limit. Asks for larger ones and for refunds
- Counts the cash, and sees what was expected only afterwards
- Sees bills one by one. Never the hotel's income, expenses or reports

**Housekeeper**

- Room number, room type, what to clean and by when, problems, things found
- No guest names, no phone numbers, no money

**Restaurant and bar**

- The menu, tables and their own bills
- To put a bill on a room: the room number and the guest's last name, nothing else

**Guest**

- Their own booking on their own phone, without an account

A person can hold two roles. The rules about two people count people, not roles.

## Rules the system must keep

Each rule gets a test with its number, first in the database and then on the screen. "Two at once" means that the test really sends both requests at the same moment.

**Rooms**

- **HOT-01** A room is never given to two guests for the same night. This also covers rooms under repair, day use and rooms kept for the front desk computer. _Test:_ twenty people book the last room at once and one gets it; the same for booking against moving, against a longer stay, against a repair and against the booking page; a direct write to the table is refused.
- **HOT-02** The price agreed at booking stays, for every night of it, even if the price list, the season or the weekend price changes later. A longer stay uses the prices of the day it is made longer. _Test:_ change all prices after booking, then check the bill to the cent.
- **HOT-03** A night goes on the bill once, however often the counting runs. A cancelled night does not come back by itself. _Test:_ count twenty times at once, cancel a night, count again.
- **HOT-12** Without internet, the front desk computer uses only rooms the database has already kept for it: the room of a guest who arrives today, or one of tonight's walk-in rooms. Such a room is given to nobody else until that computer has reported. _Test:_ cut the connection, move the booking from another computer, check in on the first one, connect again: one guest in one room, and nothing lost.
- **HOT-14** A hall is never booked twice for the same half hour, with the time for setting up and clearing included. _Test:_ as HOT-01, with events that touch, overlap and contain each other.
- **HOT-15** Two guests are never checked in to one room at the same time, and a room must be clean before check-in. _Test:_ two check-ins at once; check-in while the last guest is still there.

**Money**

- **HOT-04** US and Liberian dollars are never added together. A bill has one currency. Paying with the other one writes down both amounts and the rate, and the rate of an old payment never changes. _Test:_ part payments in both currencies, a new rate in between, then every total.
- **HOT-05** Bills and payments are never deleted or edited. A mistake is cancelled with a reason, and both lines stay. _Test:_ delete and change as every role, and as the server itself.
- **HOT-06** Mobile money and bank payments count only after staff found the money in the account, and a reference works once in the whole hotel, however it is typed. _Test:_ the same reference twice at once, with spaces and small letters.
- **HOT-07** Whoever asks for a refund, a large discount or an expense cannot approve it, also with two roles. A refund is never more than what was paid. _Test:_ every role on its own request; two approvals at once.
- **HOT-08** Nobody checks out with an unpaid bill unless the Manager or Owner writes down why and when it will be paid. The bill stays open in the guest's name. _Test:_ check-out as each role, with nothing and with one cent open.
- **HOT-09** The person who counts gives the number before the system shows what it expects. Somebody else closes the day. A closed day never changes, and a correction is a new line on a new day. _Test:_ ask for the expected amount before counting; close with your own count; pay and cancel while the day is being closed.
- **HOT-16** The limits for discounts and expenses are set by the Owner and checked by the database. Splitting a discount into small ones does not get around them. _Test:_ at the limit, one cent above, and in three parts.
- **HOT-17** Tax is off at first. If the hotel switches it on, the rate is saved on every line, and old bills keep theirs. _Test:_ change the rate in the middle of a stay.

**Privacy**

- **HOT-10** Housekeepers never receive guest names, phone numbers or money, on the screen or behind it. The restaurant receives a room number and a last name, only for guests who are here now. _Test:_ read every table and function as each role, and search the answers for a sample guest.
- **HOT-11** The booking page shows free room types and prices only. Never guests, room numbers, or how full the hotel is: above 3 it says "available". _Test:_ read everything the page receives; try dates and codes by guessing.
- **HOT-13** An ID number is asked for only if the hotel switches it on. Every opening is recorded, and it is never kept on a computer or in a message. _Test:_ open it as each role and read the log; search the device storage.
- **HOT-18** A booking opens only on the guest's phone or with a link that works once. A booking number or phone number alone opens nothing. _Test:_ use a link twice; use a number without the link.
- **HOT-19** Messages go only to guests who agreed. The text holds no ID number, no room number and no other guest. _Test:_ all texts, and a guest who said stop.
- **HOT-20** One hotel never sees another. _Test:_ the shared test for all products, with a hotel added.

**Without internet**

- **HOT-21** What was done without internet arrives once, keeps the time it really happened and its receipt number, and is never lost. If it cannot be used as it is, it waits under "Needs attention" for the Manager. _Test:_ send the list twice, send it in parts, close the browser in between, sign in again.
- **HOT-22** A day cannot be closed while a front desk computer still has work to send, unless the Manager confirms it in writing. Late work then counts on the next day, with its real time. _Test:_ both ways.

## How HOT-01 is guaranteed by the database

- There is one table, `room_nights`, with one row for each room and each night that is taken. Its primary key is **room and night together**. PostgreSQL refuses a second row with the same key, whatever the screens do.
- **Everything that takes a room writes there:** bookings, walk-ins, stays, day use, repairs, and rooms kept for the front desk computer. There is no second list that could disagree.
- **A booking takes a real room from the start.** The system chooses the room, and the front desk can change it later. So a room type cannot be oversold either.
- **All nights or none.** A booking of four rooms for three nights writes twelve rows in one step. If one is taken, nothing is saved, and the screen offers what is still free.
- **Nobody writes to this table directly.** No role has permission, also not the server's own key. Only the booking functions can, and they check the role first.
- **Two people at once:** whatever gives, moves or frees a room takes the same lock first, so people take turns. The second person waits a moment and then sees the room as taken. If a lock were ever forgotten, the primary key would still refuse.
- **A second guard:** when a change is saved, the database checks that every open booking has exactly its own nights, no more and no less.
- A longer stay adds rows. A shorter stay or a cancellation frees the coming nights. Moving changes the room of the coming nights in one step.
- Halls work the same way with one row for each hall and half hour.

## What works without internet

**Front desk, on a computer the Owner made a front desk computer**

- See the room board, the calendar, today's arrivals and the bills of guests who are here
- Check in a guest who arrives today, in the room of the booking
- Take a walk-in guest for one night, in tonight's kept rooms
- Take cash and mobile money, and print or show a receipt
- Add extras to a bill
- Check out a guest when everything is paid
- Mark a room clean, report a problem
- Count the cash
- Write down a new booking for later. The screen says clearly: **not confirmed yet**. It is confirmed when the internet is back and a room is free

**Housekeeper, on a phone**

- See the list, mark rooms as started and clean, report a problem or a thing found

**Restaurant**

- Make a bill, take cash, or put it on a room that was occupied when the internet went away

**Needs the internet**

- Any other room, a longer stay, moving a guest
- Discounts above the limit, refunds, cancelling, leaving with an open bill
- Prices, companies, halls, reports, messages, closing the day, the booking page, signing in

**How rooms stay safe**

- Every day some free rooms are kept for the front desk computer, for that night only. The Owner sets the number, and 0 switches it off. While there is internet, that computer uses them like all others. Nobody else can take them, so on a full night they may be the last ones sold.
- If the office moves or cancels a guest of today, the old room stays kept until the front desk computer has seen the change. With internet that takes seconds. Without it, the room waits.
- If the internet is away longer than the night, the kept rooms of that night simply end. New ones are kept when the computer is back.

**How money stays safe**

- Each front desk computer has its own receipt numbers, for example D1-0031. They stay the same afterwards, and a missing number is seen at once.
- Mobile money taken without internet is marked "to check", and its reference is checked when it arrives.
- The last exchange rate the computer knows is used and printed on the receipt.
- Everything that was done is kept as a list on the computer and sent in order. The server first stores each line, then uses it. A line that no longer fits is shown to the Manager and never thrown away.

**What stays on the computer**

- Names, phone numbers and bills of guests who are here or arrive today, and names in the two weeks of the calendar. No ID numbers, no reports, no past guests.
- It is removed at sign-out and when the session ends after 12 hours. Work that was not sent stays for the same person, who sends it by signing in again. This is how Corex Church already does it.

## The data, and who may read and change it

Nobody changes a table directly. All writing goes through functions that check the person's role. "Office" means Owner and Manager.

**Rooms**

- `room_types`, `prices`, `seasons`: everybody in the office and at the front desk reads, the Owner changes
- `rooms`: all staff read number, type and state. The Owner adds rooms, the housekeeper and front desk change the state
- `room_nights`: read by the office and front desk. Changed only by the booking functions
- `repairs`: read by office, front desk and housekeeper. The cost is for the office only
- `found_things`: housekeeper writes, office and front desk give back

**Guests and stays**

- `guests`: office and front desk
- `guest_ids`: closed. One function shows one number and writes down who opened it
- `bookings`, `booking_rooms`, `booking_prices`: office and front desk. The agreed price of each night never changes
- `stays`: office and front desk. The housekeeper gets a list without names through a function, the restaurant gets room and last name
- `guest_phones`: only the server, with the secret stored as a hash

**Money**

- `bills`, `bill_lines`, `payments`: office and front desk read. Never edited or deleted. A bill belongs to a stay, an event, a restaurant table or a company's month
- `deposits`: as payments. They count after the check
- `rates`: everybody at the front desk reads, the Manager and Owner add a new one
- `requests`: refunds and large discounts, with who asked and who approved
- `days`, `cash_counts`: the front desk writes its own count. The expected amount is sent only after that
- `expenses`: office only

**What a hotel can switch on**

- `menu_items`, `orders`, `order_items`: restaurant, office. The front desk reads orders on a room
- `companies`, `company_guests`, `company_prices`: office changes, front desk reads who may stay and what is paid
- `halls`, `hall_times`, `events`: office and front desk
- `messages`: office and front desk

**Without internet**

- `desk_computers`: the Owner adds and removes them. Holds the receipt series and when the computer was last heard
- `desk_entries`: everything that arrived from such a computer, with its time and result. Office reads all, the front desk its own

Users, settings, features and the activity log are the shared parts all Corex products use. Every table above is in the activity log.

## The blocks

Each block ends with tests, a check for faults and a push. The database rules come first in each block, then the screens, on a computer and on a phone.

- [x] **H1. Foundation:** the new app, sign-in and the five roles, settings, features, rooms, room types, prices, weekends and seasons, the first-day screen for a new hotel
- [x] **H2. Bookings:** HOT-01 and HOT-02, new booking with one or more rooms, walk-in, moving, longer and shorter stays, cancelling, guests and past stays, the calendar on a computer and a phone
- [x] **H3. The house:** room board, check-in, day use, rooms under repair, the housekeeper's phone
- [x] **H4. Bills and payments:** nights by themselves, extras, discounts, both currencies and the rate, receipts as PDF, mobile money to check, refunds, check-out
- [x] **H5. The day and expenses:** counting the cash, closing the day, corrections, expenses with asking and approving, the Manager's and Owner's dashboards
- [x] **H6. Without internet:** front desk computers, kept rooms, everything in the list above, "Needs attention"
- [x] **H7. The booking page:** for guests on their phone, deposits, cancelling, protection against people who block rooms and never pay
- [x] **H8. Restaurant and house extras:** menu, tables, bills on a room, repairs with their cost, lost and found
- [x] **H9. Companies:** agreed prices, who may stay, what the company pays, one invoice for each month, statements
- [x] **H10. Halls and events:** hall calendar, by the hour or day, packages, setting up, deposits and parts, rooms for the event
- [x] **H11. Messages:** WhatsApp texts ready to send, texts the hotel can change, optional SMS, who agreed
- [x] **H12. Reports:** rooms taken, average price, money per room, received, unpaid, expenses, cash differences, companies, as PDF and Excel. Then a check of all screens against the mock-up
- [x] **H13. The demo:** Corex Guesthouse with 24 rooms, one floor under repair, a full weekend, a wedding, a company and an unpaid bill. One-click roles, a tour for each role, nightly reset. The newest main version is taken in first
- [ ] **H14. Website and Corex Admin:** product page, quote form, client records, handbook. I stop here and ask for the prices if they are not approved. All of it is built except the prices: the owner was asked on 25 December 2026
- [x] **H15. Security audit** of everything above, with fixes, in `docs/audits/hotel.md`. Then the message for the session that checks and merges
- [ ] **Last. The owner's part:** the demo's address and settings, and a try on real phones and a real front desk computer

## Not in this version

- Booking.com, Expedia or any other channel. A calendar feed is not a real connection, so nothing is promised.
- Card payments and paying online. Guests report what they sent, and staff check it.
- Messages that go out by themselves. WhatsApp asks for a paid business connection for that. For now the text is ready and a person presses send.
- Kitchen screens, recipes, and the stock of food and drinks.
- Self check-in, door locks, forecasts.
- Several hotels in one system. A second hotel gets its own.
- Payroll and full bookkeeping. Corex Finance does that.
- Reports for the tourism authority or tax office. First a hotel must show which ones it really hands in. Corex gives no tax advice.

## Risks

- **Internet away for more than a day.** Kept rooms are for one night. After that only arrivals the computer already knew about can check in, and only for the day it knows. The paper list for emergencies can be printed every evening.
- **A stolen or shared front desk computer.** Names and bills of current guests are on it. The computer needs its own password and a screen lock. This goes into the handbook, and the Owner can remove the computer from the list.
- **A small hotel with one person.** Two people are needed to give money back and to close the day. A hotel needs at least two people who sign in, usually the Owner and one at the front desk.
- **A room that is hard to fill.** Because each booking has a real room, short gaps can appear between bookings. The system picks the room that leaves the fewest gaps, and the front desk can move bookings that have not arrived.
- **Tax rules can change in 2027.** The system has one tax line with a rate the hotel sets. If the law asks for more, that is a new decision.
- **Size.** This is about as large as Church. Halls and the stronger front desk without internet are the parts added after the first mock-up. They have blocks of their own, so a delay there does not stop the rest.
- **Real hotels have not seen it yet.** Showing the mock-up to two hotel owners before H4 would be the cheapest way to find a wrong idea.

## Open decisions, with my suggestion

Approving the plan approves these suggestions. Each can be changed later.

1. **Rooms kept for walk-ins without internet:** 1 for every 12 rooms, at least 1. For 24 rooms that is 2.
2. **Guest names on the front desk computer:** allowed, only for guests who are here, arrive today or are in the two weeks of the calendar, and removed as described above. Without this, the front desk cannot work without internet.
3. **How long a sign-in lasts:** 12 hours, as in Church and Loyalty, so that it covers a night shift.
4. **First limits:** front desk discounts up to 5%, Manager up to 20%, Manager's expenses up to US$200. The Owner changes them under Settings.
5. **Who checks mobile money:** front desk, Manager or Owner, always with the name of who found it. The Manager sees the list when closing the day.
6. **Unpaid bookings from the booking page:** the room is held for 12 hours, and one phone can hold two unpaid bookings.
7. **WhatsApp:** a person presses send. No cost.

No new outside packages are planned, and nothing here costs money. The demo later needs one more free Vercel project, which the owner creates.

## For developers

- **App:** `apps/hotel`, bound to `@corex/product` like the others (`lib/product.ts`, `lib/sign-in.ts`). Product name `hotel`, `packages/db/hotel/migrations` from `0001`, demo schema `demo_hotel`, local port and e2e projects next to Church's.
- **Roles:** `admin` (shown as Owner, so the core policies for settings, users and the activity log apply), `manager`, `front_desk`, `housekeeper`, `restaurant`. Guests have no Supabase account.
- **Functions:** `security definer`, empty `search_path`, role and feature checked inside. No insert, update or delete policies on hotel tables. On `room_nights` and `hall_times`, write rights are also revoked from `service_role`; seeding uses the same functions.
- **`room_nights`:** `(room_id, night)` primary key, `kind` in `booking`, `day_use`, `repair`, `kept`, and exactly one source id for the kind. A deferred constraint trigger compares `booking_rooms` with their nights. Rows are freed by delete; the history is in `bookings`, `stays`, `bill_lines` and the activity log.
- **Locks:** rooms by `number`, then nights ascending, everywhere. `unique_violation` becomes a sentence for the user. `hall_times` has `(hall_id, starts_at)` in half hours, so no `btree_gist` is needed.
- **`stays`:** unique index on `room_id` where the stay is open (HOT-15).
- **Nights on the bill:** unique index on `(stay_id, night)` for night lines, cancelled ones included. `count_nights()` runs when a bill, the board or a report is opened and when the day closes. Nothing depends on a scheduled job.
- **Money:** integer minor units with a currency on every row. `payments` keeps the amount received, the rate and the amount on the bill. The hotel's own tables, no core billing tables, for the same reasons as Church. References use `plain_reference` and an advisory lock, as in Clinic.
- **Closing:** locks the day's row first. A payment takes the same lock, so none can slip into a day while it closes.
- **Without internet:** the shared outbox stays as it is. Every action is a new `desk_entries` record with an id made on the device, so the rule "only new records" of `docs/offline.md` holds. `desk_apply(entry)` stores it first and then does the work in a sub-transaction. The device keeps a read copy in its own Dexie database, removed by the same clean-up as the outbox.
- **Kept rooms:** `kind = 'kept'` with the computer's id. A change to tonight's rooms gets a version number. The old room becomes `kept` and is freed when the computer has confirmed that version.
- **Shared files that get additions:** `SESSION_HOURS`, demo accounts and tours in `packages/core`, the product lists in `packages/db/src`, the e2e and demo-reset workflows, `scripts/school-env.mjs`, `playwright.config.ts`, and the Admin and website lists where Church appears. None changes how another product works. The full list goes into the handover.
- **Tables on screen:** one hotel component with an outer border, a grey head, a line under every row and a stronger line above totals. The shared `Table` is not changed.
- **Lists:** anything that can pass 1,000 rows uses `selectAll` with a unique order.
- **SPEC.md:** Section 6.4 lists Hotel & Guesthouse as on request. The owner's choice of hotel as the next product replaces that.
