# Audit of Corex Loyalty (blocks L1 to L8)

Date: 23 December 2026. Scope: the whole product: the database rules, the guest's pages, the staff's pages, messages and texts, the menu assistant, the public demo and presenter mode, and what Loyalty changed on the website and in Corex Admin. Only critical or important items are listed.

## Result

No critical defects and no way found to see or change another person's data. Two mistakes in the rules for cancelled stamps were found and fixed, and the outside packages with known problems were updated.

Checks after the fixes, all passing:

- Lint, types, unit tests and all six builds.
- 410 database tests.
- 230 browser tests on this computer: Loyalty, its demo, Corex Admin, and the High School and Clinic demos, with accessibility, overflow and touch-target checks. The other apps' browser tests run on GitHub.

## Fixed during this audit

Both fixes are in `packages/db/loyalty/migrations/0005_cancelled_stamps.sql`, each with a test that failed before.

1. **Two mistakes in a row could not be put right** (important, wrong records). When the last stamp of a full card and the first stamp of the next card were both mistakes, the second could not be cancelled: the app stopped with an error. Now the full card opens again.
2. **A thank-you for inviting a friend could be lost** (important, wrong records). When the friend's first stamp was cancelled and added again, for example after a wrong bill, the guest who invited them lost the reward for good. Now it comes back with the new stamp.
3. **A free item and a cancelled stamp at the same moment** (minor). Giving the item now waits for the guest's card like every other action, so one cannot slip past the other.
4. **Packages.** `glob`, `minimatch` and `semver` had six moderate warnings. They only read our own file names while building, but fixed versions exist now and are in use in every app. `pnpm audit` lists nothing. The versions chosen had been public for at least three weeks.

## What was checked, and held

- **Who may do what.** A script acted as the owner, a manager, a waiter, a stranger and a visitor without sign-in on every table: read, change and delete, all undone. Waiters read the menu, the tables and the stamp card rules only: no guest list, no phone numbers, no messages, no totals.
- **The database's own doors.** Nothing can be run or read without signing in. Every table has row-level security, every list follows the reader's own access, and the secrets of guests' phones are readable by nobody.
- **The guest's card.** It opens with a long random secret kept on the phone; the database stores only a fingerprint of it. Typing someone's number never opens their card. A code for a new phone works once, for ten minutes, and closes the old phone.
- **Stamps and rewards.** Two waiters at the same moment give one stamp. A visit saved twice counts once. A reward is used once, by its own guest, inside its dates, and never above the limit the owner set.
- **Text messages.** The daily address does nothing without its secret. A text is written down before it is sent, so nobody gets it twice, and at most 200 go out a day. Keys go only to the provider's address.
- **The assistant.** The AI gets the menu and the question, never the guest's name, number or card. Every price, name and diet is checked against the menu before a guest sees the answer. Allergy questions never go to the AI. Questions are limited per phone, per network and per month.
- **The demo.** It sends no messages, never calls the AI, and never stores a phone number a visitor types.
- **Typed text.** Excel files store text as text, links stay on the same site, and nothing a guest writes is shown as code.
- **The device.** Guest pages, PDFs and downloads are never kept for offline use.

## Known limits

- **A waiter can give a stamp to a friend who did not eat.** One stamp a day and the waiter's name on each stamp make it visible, not impossible. The owner sees it under Activity and in the reports.
- **Joining tells you whether a number already has a card.** The guest needs that message to know what to do. Only that is shown, and tries are limited.
- **Limits per network trust the web host.** On Vercel the visitor's address is reliable. A client who hosts the app on their own server must put it behind a proxy that sets the address itself.
- **Erasing a guest** removes the name, number, comments and message texts. Their code, which starts with their initials, stays in the history of stamps.
- **Coverage.** Every database file, server action and download, and the message and assistant code were read line by line. Layout and texts were covered by tests. The camera was tested with a filmed screen, not on a real phone: that is on the owner's list. The demo is not online yet, so its live settings were not part of this.
