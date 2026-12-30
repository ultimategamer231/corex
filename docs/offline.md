# Offline use

The School, Clinic, Finance, Loyalty and Church apps keep working for a few tasks without a connection (SPEC.md 10). The rule: **offline, only new records are created.** Editing, deleting, approvals, billing and reports always need a connection, so records saved offline never conflict with anyone else's work.

| App     | Works offline                                                                                                                                                                                                                     | Needs a connection                                                                           |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| School  | Saving a class register; scores for students who have none yet                                                                                                                                                                    | Signing in, changing saved scores, approvals, locking, course planning, fees, PDFs, settings |
| Clinic  | Registering a patient; recording vitals                                                                                                                                                                                           | Signing in, clinical notes (never kept on the device), appointments, billing, reports        |
| Finance | New income and expenses, with a receipt photo of up to 2 MB                                                                                                                                                                       | Signing in, transfers, invoices, payroll, voids, reports, settings                           |
| Loyalty | Stamps at the counter                                                                                                                                                                                                             | Rewards, cancelling, guests, menu, reports, settings                                         |
| Church  | Checking in at the door (scan or name), guests, undoing a check-in not sent yet; the Bible, once saved                                                                                                                            | Everything of the office, undoing a check-in that was sent                                   |
| Hotel   | At a front desk computer: rooms, calendar, bills, check-in, walk-in guests in kept rooms, payments with receipts, extras, check-out, cleaning, problems, counting the cash; on a housekeeper's phone: rooms to clean and problems | Any other room, longer stays, discounts, refunds, closing the day, reports, settings         |

## For staff

1. **Install the app** while online: in Chrome or Edge on Windows, click the install icon in the address bar; on Android, choose "Add to Home screen". Open the pages you use (for example Attendance or the Queue) once while online, so they are on the device.
2. **Offline**, the top bar says **Offline**. Save the form as usual: the record appears under "Waiting to sync" with a **Pending sync** badge, and the top bar counts the changes waiting.
3. **Back online**, records are sent automatically: when the connection returns, when you come back to the app, and every minute. They disappear from "Waiting to sync" once the server has them.
4. If a record cannot be sent (for example your account was suspended, or the class was closed), it stays in the list marked **Not synced** with the reason. Fix the cause and press **Sync now**, or **Discard** it (you are asked to confirm).
5. **Signing out** deletes the records and pages kept on the device. If records are still waiting, you are warned first. When a session ends on its own (after 8 hours, or 4 in the Clinic), the device is cleared the same way, so sync before you stop for the day. Church is the exception: check-ins that were not sent stay for the same usher, who sends them by signing in again (M-20). The words of the Bible stay on the device too: they are nobody's data.

## How it works

- The apps are installable (Serwist service worker): the app shell and the pages last opened online are kept on the device; other pages show an offline page. The Clinic keeps only the front desk, the patient search and the empty registration form (`apps/clinic/lib/offline-pages.ts`); everything medical or about money always comes from the server (SPEC.md 10.1). Never kept anywhere: PDFs, spreadsheets and other downloads (recognised by what they are, not by their address), and stored files.
- Records wait in an outbox in the browser's IndexedDB, one per signed-in user (`packages/core/src/offline`). Each record has an id made on the device.
- Each record is sent to the app's sync action, which checks the member's current access and role first (OFF-03), validates the record with the same rules as the online form, and inserts it without overwriting anything already stored. Sending the same record twice stores it once (OFF-02). A Finance receipt photo travels with its record.
- A Church member's own page has a separate, small service worker (`apps/church/public/my-sw.js`). It keeps the card for the door and, once saved, the Bible; giving and events always need a connection. Test: `e2e/church/member.spec.ts`.
- **Finance devices** (`docs/finance-plan.md`, F11) go further: `apps/finance/lib/books` keeps a copy locked with a key for each person in its own database `corex-books`, and `components/books` draws the pages without internet at their usual addresses. The device talks to `/api/books/*`, not to server actions, so an old version of the app can still send. While the cache `corex-keep-books` is there, `app/sw.ts` keeps no page of the server. Tests: `e2e/finance/device.spec.ts`, `packages/db/test/finance-devices.db.test.ts` and `apps/finance/lib/books/*.test.ts`.
- Tests: `e2e/clinic/offline.spec.ts` (patient and vitals; suspended member; sign-out), `e2e/finance/offline.spec.ts` (expense with photo), `e2e/school-hs/offline.spec.ts` (register), and the outbox unit tests in `packages/core`.
- The service worker file is made once, by the build. Never call `revalidatePath("/", "layout")`: it throws that file away too, and a published server cannot make it again. Use `refreshPages("/")` from `@corex/product/refresh` (the linter checks it).

## Hotel

The front desk of a hotel cannot stop, so Hotel goes further than the other apps (`docs/hotel-plan.md`, HOT-12, HOT-21 and HOT-22).

- **A front desk computer** is named by the Owner in Settings, Computers, on the computer itself. Its secret is in a cookie that pages cannot read (`corex-desk`), and the database keeps only the hash.
- **The copy of today** (`desk_copy()`) is on the device in the cache `hotel-desk`: rooms, guests of today and tomorrow, their bills, and two weeks of the calendar. It never has ID numbers. It is asked for every minute and after every page, and removed when somebody signs out.
- **Without internet** the service worker answers every page with `/~offline`, which shows the same pages from the copy and the work done since (`lib/offline/state.ts`, `components/offline`).
- **The restaurant** (menu, open bills, room and last name of who may sign) and **the housekeeper** (rooms to clean) keep their own small copy on any phone or tablet.
- **Work** goes to the outbox and later, in order, to `/api/desk/entries` and `desk_apply()`. That function stores it first and then uses it. What cannot be used waits in "Needs attention".
- **Tests:** `packages/db/test/hotel-offline.db.test.ts`, `apps/hotel/lib/offline/state.test.ts` and the Playwright project `hotel-offline`, which cuts the internet.
