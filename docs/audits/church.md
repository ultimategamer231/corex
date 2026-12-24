# Audit of Corex Church (blocks C1 to C12)

Date: 23 December 2026. Scope: the whole product: the database rules, the staff's pages, the member's own page, check-in with and without internet, money, messages and texts, certificates, branches, the public demo, and what Church changed on the website and in Corex Admin. Only critical or important items are listed.

## Result

No critical defects, and no way found for one person to see or change another person's giving. Three important and three minor weak points were found and fixed. Outside packages: `pnpm audit` lists nothing.

## Fixed during this audit

Items 1 to 5 are in `packages/db/church/migrations/0013_audit.sql`, each with a test that failed before. Item 6 is in `apps/church/lib/keep-page.ts`.

1. **A head pastor could add a receipt in somebody else's name** (important). Past the app, straight to the database, a head pastor could attach any stored file to an expense and write another person's name under it. Now only the app's own function adds receipts, and it writes the name itself. The shared invoice and announcement tables, which Church does not use, are closed too.
2. **Forgetting somebody did not forget everything** (important, privacy). When the church removed a person, their phone number could stay on the list of sent messages, and a second record of the same person, as a guest or in soul-winning, could stay too. Now all of it goes. See the first limit below.
3. **The same mistake could be corrected twice** (important, money). Two treasurers could each ask to correct the same gift, and a pastor could approve both, so the amount was taken off twice. Now one correction of a gift waits at a time.
4. **The second counter could guess the first count** (minor). By sending many counts and looking at which line still differs, somebody could work out what the other person counted. Now one person can count the same offering 30 times at most.
5. **Money and members could be put in a closed branch** (minor). The app does not offer it, but the database accepted it, and such money would be missing from the lists of open branches.
6. **The Bible could say "Works offline" too early** (minor). The phone kept the page before its parts. When the internet stopped in between, the Bible or the card opened empty. Now the parts come first, and the words appear only when everything is there.
7. **Two rules left over from Loyalty** for an address Church does not have were removed.

## What was checked, and held

- **Who may do what.** A script acted as the head pastor, a pastor, the secretary, the treasurer, an usher, a department head, a stranger and a visitor without sign-in on every table and every function, all undone. An usher reads no phone numbers, no giving and no messages. A department head reads no giving, and sees only their own department and the people they follow up.
- **Every page and every button** checks the role again on the server, and the database checks it once more.
- **Giving.** Names are for the treasurer only, unless the church opens them for its pastors. Nothing is changed or deleted after a day is closed; a correction is a new line with a reason that somebody else approves. Nobody approves their own request. Liberian and US dollars are never added together.
- **The activity log** leaves out who gave what, the counts and the visit notes, so it does not go around those rules.
- **The member's page.** It opens with a long random secret kept on the phone; the database stores only a fingerprint of it. A link works once and for a day. Giving opens only after the treasurer typed the six numbers from that phone.
- **The QR code** opens nothing by itself. A stranger who scans it sees a page that explains what it is.
- **Branches.** Staff see their own branch only, in every list, report and download.
- **Check-in without internet.** The usher's phone keeps names and departments, never phone numbers, and forgets them at sign-out. Only check-ins it could not send yet stay, for the same usher. A check-in that arrives twice counts once.
- **Files.** An imported list is limited in size and rows, and read as text only. Receipt photos open only for those who may see the expense. Excel files store text as text.
- **Certificates.** The public check page needs the long code on the paper and says only what the paper says.
- **Messages.** Somebody who asked for no messages is on no list. A text is written down before it is sent, so nobody gets it twice.
- **The demo.** It sends no messages, stores no photos and never stores a phone number a visitor types.

## Known limits

- **A forgotten person who asked for no messages:** their phone number, without a name, stays on the "no messages" list. Otherwise the church could write to them again by mistake.
- **The head pastor decides who has an account,** so they could give somebody they trust the treasurer's role. The activity log shows it.
- **One treasurer can record a mobile money payment as checked** without a second person. The reference number is kept, so the church can compare it with its statement.
- **Somebody can check in a friend who is not there** by showing a photo of their code. The usher sees the name on the screen.
- **In the demo, visitors share the same sample church.** What one visitor writes, others may see until it is cleared after some hours.
- **Limits per network trust the web host.** On Vercel the visitor's address is reliable. A client who hosts the app on their own server must put it behind a proxy that sets the address itself.
- **Coverage.** Every database file, server action and download was read line by line. Layout and texts were covered by tests. The camera was tested with a filmed screen, not on a real phone: that is on the owner's list. The demo is not online yet, so its live settings were not part of this.
