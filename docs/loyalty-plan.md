# Corex Loyalty: the plan

How the stamp card product is built, block by block. The decisions behind it are in [loyalty.md](loyalty.md); the screens are the approved mock-ups.

## How it works

1. A guest scans the QR code on the table with the phone's camera and joins with a name and phone number. No app and no password.
2. The guest's phone shows a stamp card with its own QR code.
3. The waiter scans that code inside Corex, or types it, enters the bill and adds the stamp.
4. When a reward is due, Corex works out the discount and the waiter confirms it.
5. The owner sees guests, stamps, rewards, ratings and messages, and can change the card.

## Rules the system must keep

Each rule has a test with its number.

- **LOY-01** Only staff add stamps, and every stamp keeps the person's name and the time.
- **LOY-02** One stamp per guest per day, unless the owner allows more.
- **LOY-03** A bill below the smallest amount earns no stamp.
- **LOY-04** The discount is worked out by the database and never passes the owner's limit.
- **LOY-05** A reward works once, for one guest, and only until its last day.
- **LOY-06** Changing the card affects new cards only. A started card keeps its rewards.
- **LOY-07** A mistake is cancelled with a reason, never deleted.
- **LOY-08** A phone number alone never opens a card. A second phone is added by staff, with a code that works once.
- **LOY-09** Messages go only to guests who said yes, at most one a week, and a guest can stop at any time.
- **LOY-10** The Google review button is the same for every rating.
- **LOY-11** A waiter can find a guest by code or number but cannot list or export guests.
- **LOY-12** The menu assistant mentions only dishes, prices and allergens on the menu.
- **LOY-13** One business never sees another's guests.

## The blocks

- [x] **L1. Database:** tables, access rules, stamps, rewards, limits, and tests of every rule
- [x] **L2. Scanning:** table QR codes, joining, the guest's card, and the waiter's camera scanner
- [x] **L3. The owner's screens:** dashboard, guests, stamp card editor, rewards used, table codes to print, reports, settings
- [x] **L4. Messages, ratings and invitations:** WhatsApp with one press, optional SMS provider, ratings, bring a friend
- [x] **L5. Menu and assistant:** menu editor, better built-in answers, live AI for clients with a monthly limit
- [x] **L6. The demo:** Corex Restaurant and Bar, one-click roles, guided tours, presenter mode, nightly reset
- [x] **L7. Website and Corex Admin:** product page, prices, quote form, client records
- [x] **L8. Security audit** of everything above, with fixes: [report](audits/loyalty.md)
- [ ] **Last. The owner's part:** the demo's address and settings, a live AI key, a try on a real phone

## Not in this version

Taking payments, ordering food, table bookings, a guest app in the stores, and one account shared by several branches (each branch gets its own for now).
