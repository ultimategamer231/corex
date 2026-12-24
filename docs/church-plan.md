# Corex Church: the plan

How the church product is built, block by block. The decisions behind it are in [church.md](church.md); the screens are the approved mock-ups.

## How it works

1. The secretary adds the members, or brings them in from Excel. Each member gets a number and a QR code, on a printed card or on their phone.
2. On Sunday the ushers scan the codes at the door. Guests are written down in a few seconds. It works without internet.
3. After the service two people count the offering, each on their own. When both counts agree, the treasurer closes the day.
4. New people go to the soul-winning list, where somebody calls and visits them until they join.
5. The pastor sees how the church is doing, approves spending and signs certificates.
6. A member opens their own page on their phone: card, events, Bible and, once the treasurer has opened it, their giving.

## Who can do what

**Pastor**

- Sees members, attendance, soul-winning and every report
- Sees giving and pledges as totals, without names
- Approves expenses and corrections, signs certificates, changes the settings and the users

**Secretary**

- Keeps members, families, departments, events, messages and certificates
- Can be the second person who counts, and then sees that count only
- Sees no other giving, pledges or expenses

**Treasurer**

- Records giving, pledges and expenses, checks mobile money, closes the day
- Sees members' names and numbers, but no notes from visits
- Cannot approve expenses

**Usher**

- Checks people in and writes down guests
- Sees names only: no phone numbers, no giving, no list to download

**Department head**

- Sees the members of their own department and takes its attendance

**Member**

- Sees only their own page

A person can hold two roles, for example a treasurer who is also a department head. The rules about two people still count people, not roles.

## Rules the system must keep

Each rule gets a test with its number.

**People**

- **CHU-01** A member is checked in once for each service, even when two ushers scan at the same time or a phone sends its list twice.
- **CHU-02** A check-in made without internet is never lost, and keeps the time it really happened.
- **CHU-03** Nobody is called "away" because the church did not record its services. Six weeks count only services that were recorded, and an excuse stops the count.
- **CHU-04** An usher never receives phone numbers, notes or giving, on the screen or behind it.
- **CHU-05** A department head sees only their own department.
- **CHU-06** Notes from visits are seen by the pastor, the secretary and the person following up. Nobody else.

**Money**

- **CHU-07** Liberian and US dollars are never added together or converted.
- **CHU-08** Two different people count each offering. The second does not see the first count. The day closes only when both agree.
- **CHU-09** A closed day never changes. A correction is a new line with a date and a reason, asked by one person and approved by another.
- **CHU-10** Money records are never deleted or edited. A mistake is cancelled with a reason.
- **CHU-11** Mobile money and bank payments count only after the treasurer has checked them, and each one only once.
- **CHU-12** What is left of a pledge always comes from the payments, and is never typed.
- **CHU-13** Whoever asks for an expense cannot approve it, and nothing is paid before approval.
- **CHU-14** Only the treasurer and the member see what a member gave. If the church opens names to the pastor, the treasurer sees that this was changed, when and by whom.

**Members' phones**

- **CHU-15** A member number, QR code or phone number alone never opens a page. A phone is opened with a link that works once and ends after a day.
- **CHU-16** Giving stays closed on a new phone until the treasurer opens it for that phone. The secretary sends the links, and must not be able to see giving that way.
- **CHU-17** Messages go only to people who did not ask to stop.

**Records and branches**

- **CHU-18** Every certificate has its own number, and a signed one cannot be changed. A mistake is cancelled and a new one is made.
- **CHU-19** A branch sees only itself. Only people given all branches see the others.
- **CHU-20** A member who moves to another branch keeps their history. Giving stays with the branch that received it.
- **CHU-21** One church never sees another church.
- **CHU-22** The Bible has all 66 books and 31,102 verses, and works without internet once saved on the phone.

## The blocks

Each block ends with tests, a check for faults and a push. The database rules come first in each block, then the screens.

- [x] **C1. Foundation:** the new app, sign-in and roles, branches, members, families, departments and settings in the database. The QR code, camera scanner, WhatsApp list and SMS parts of Loyalty move to a shared place, so both products use the same code.
- [x] **C2. People:** member list and profile, adding and editing, Excel import with duplicates found, cards to print, excuses, departments and the department head's page
- [x] **C3. At the door:** services, the usher's scanner with or without internet, guests, attendance and who is away
- [x] **C4. Giving:** envelopes, the two counts, mobile money to check, closing the day, corrections
- [x] **C5. Pledges and expenses:** pledge campaigns, what is left, asking for and approving expenses, receipts as photos
- [x] **C6. Church life:** soul-winning, events with answers, messages by WhatsApp and optional SMS
- [x] **C7. Bible, certificates and reports:** reading and search, big screen, certificates as PDF, giving statements, all reports as PDF and Excel
- [x] **C8. The member's page:** card, events, Bible, giving and pledges, "I sent mobile money"
- [x] **C9. Branches:** the branch switcher, all branches together, moving a member, a church with three branches in the tests
- [x] **C10. The demo:** Corex Community Church with 486 sample members, one-click roles, guided tours, nightly reset
- [x] **C11. Website and Corex Admin:** product page, prices, quote form, client records. Church moves from "on request" to a real product.
- [x] **C12. Security audit** of everything above, with fixes: [report](audits/church.md)
- [ ] **Last. The owner's part:** the demo's address and settings, a try on real phones. The steps are in [owner-todo.md](owner-todo.md), part 5.

## What was checked before writing this plan

- **The Bible text:** two separate copies of the King James Version were compared verse by verse. Both have 66 books and 31,102 verses. Apart from the Psalm headings, about a dozen verses differ, all in old spellings of names and words. These were settled in C7 (52 verses), and a test checks the finished text by its checksum. It is in `apps/church/public/kjv`, one file for each book, about 1.2 MB to download. Sources: the npm packages `kjv` 1.0.0 and `bible-kjv` 1.1.3, both MIT; the King James text itself is in the public domain outside the United Kingdom.
- **Loyalty's parts:** phones opened with a one-time link, the camera scanner, printed QR codes, WhatsApp lists and SMS already exist and are tested.
- **School's parts:** a payment that waits for a check already exists and is the model for mobile money.

## Not in this version

- Taking payments online. Members report what they sent; Corex does not collect money.
- Payroll, bank accounts and full bookkeeping. Corex Finance does that.
- Other Bible translations. Most of them need a paid license.
- Live video, sermons to download, and an app in the stores.
- Children with a page of their own. A child is recorded in the family only.
- Moving money between branches.

## For developers

- **App:** `apps/church` (local port and e2e projects next to Loyalty's), bound to `@corex/product` like the other products. `packages/db/church/migrations` from `0001`; product name `church`; demo schema `demo_church`.
- **Roles:** `admin` (shown as Pastor, so the core policies for settings, users and the activity log apply), `pastor` (of one branch), `secretary`, `treasurer`, `usher`, `dept_head`. Members have no Supabase account.
- **Branches:** a `branches` table with one row from the start; members, services, giving days, expenses and events carry `branch_id`. `staff_branches` limits a user; no row for an `admin` or a user marked for all branches means all. One helper, `can_see_branch(uuid)`, is used by every policy and function. The app shows branch choices only when there are two or more active branches.
- **Money:** integer minor units with a currency on every row; no core billing tables. Writes only through functions (`security definer`, empty `search_path`, role and branch checked inside); no insert, update or delete policies on money tables.
- **Two counts:** `count_submit` stores one count per person; the other count is returned only after both exist. Closing locks the day's row first, so two people cannot close it at once.
- **Activity log:** `enable_audit` on every business table. `audit_row_visible` hides rows with giving names and visit notes from the Pastor's log, otherwise it would undo CHU-06 and CHU-14.
- **Usher list:** a function returns id, code, name and department only. It is kept on the phone for the day and removed at sign-out. Check-ins use the shared outbox and a unique key on service and member.
- **Member QR code:** a random code, not the member number, so codes cannot be guessed by counting.
- **Member phones:** as in Loyalty, only the hash of the phone's secret is stored; the service role calls `member_*` functions and nothing else. `giving_opened_by` on the device row is set by the treasurer only.
- **Bible:** one JSON file per book in the app, not in the database, with a checksum test; the service worker saves them when the reader asks. Search runs in the browser.
- **Lists:** anything that can pass 1,000 rows uses `selectAll` with a unique order.
- **SPEC.md:** Section 6.4 lists Church Management as on request; the owner's decision of 23 December 2026 replaces that.
