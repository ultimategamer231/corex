# Corex Tools: the plan

Free tools for everyone in Liberia: QR codes, invoices and receipts, CVs and PDF files. This is release 1. The mock-up was approved on 25 December 2026. Nothing here is built before the owner approves this plan.

## One page summary

- **What it is:** a new app, `apps/tools`, planned for tools.corexlr.com. It works without an account. Downloads then carry one small line, "Made with Corex Tools, tools.corexlr.com". With a free account (name, email and a code) the line is gone.
- **What stays private:** documents, photos and CVs never leave the phone. A test proves it for every tool.
- **How many looks:** 12 for invoices, each with a matching receipt, 8 table designs that go with all of them, 16 for CVs, and 8 for QR posters and table cards. Every text can be changed.
- **Outside packages:** two, only for the PDF pages. Everything else uses a small drawing engine of our own.
- **Order:** 13 blocks. It can go online after block 6, with QR codes and accounts. Each later tool can follow on its own.
- **Not in this release:** PDF to Word, making PDFs smaller, and short links, which need a separate yes.
- **Costs:** nothing new. Emails use the Resend account Corex already has, with a daily limit of their own.

## 1. How each tool works

### QR codes

A person chooses what the code opens: website, WhatsApp chat, phone call, text, Wi-Fi, contact card or email. The code appears while they type.

- Two colors, a logo in the middle, and own words under the code. Ready words to start from, such as "Scan to chat with us", "Join our Wi-Fi" and "See our menu".
- Phone numbers start with +231, and other countries can be chosen. 0770 000 123 becomes +231 77 000 0123.
- The finished picture is scanned by the tool itself before a download. If it cannot be read, the download waits and the page offers a button that fixes the cause.
- Files: picture (PNG), SVG, A4 poster, and table cards (four on one A4). "Copy picture" shows only in browsers that can do it.
- 8 looks for the poster and the cards: Framed, Clean, Bold color, Your photo, Three steps, Half and half, Side stripe, Big words. The code itself always stays dark on a light box.
- The page says that a code never expires and cannot be changed after printing.

Not in this version: places and events, dot shapes, many codes from a list, a scanner.

### Invoices and receipts

The business types its details once. An invoice has a customer, number, dates, items, discount, tax with its own name and rate, delivery, deposit, balance and notes, in US or Liberian dollars. One line can show the total in the other currency at a rate the person types.

- **One tap turns an invoice into a receipt.** The receipt names the invoice, writes the amount in words, and shows the way of payment and the balance left.
- **12 looks:** Classic, Bold, Simple, Compact, Side color, Letterhead, Corner, Framed, Big total, Elegant, Side panel, Fact bar. Each covers the invoice and the receipt, so they match.
- **8 table designs:** Color top, Lines, Grid, Striped, Boxed, No lines, Roomy, Compact. Each goes with every look.
- **Receipts** print on a full page, or two on one page: a customer copy and a shop copy.
- **Files:** A4 PDF, and a picture for WhatsApp.
- **A list of saved documents** with search and a backup file.
- The page says that Corex does not check these documents. No "PAID" stamp that looks like a bank or a mobile money company.

The order of the sums is fixed and written on the help page: items, discount, tax, delivery, deposit, balance. Tax is counted on the items after the discount. Delivery is not taxed. A deposit larger than the total shows "To give back".

Not in this version: saved customers and items, paid and unpaid, small receipt printers, delivery notes. A quotation is possible, because the title "Invoice" can be changed.

### CV

Ten steps: details, summary, work, education, skills, certificates, languages, volunteer work, references and one free section. Each can be hidden and moved. Each has examples, good words to start with, and tips for people who never had a paid job.

- **16 looks in four groups.**
  - Simple: Simple, Classic, Shaded, Compact.
  - Modern: Modern, Light side, Top color, Timeline.
  - Office and management: Professional, Results first, Two columns, Initials.
  - First job: Student, Skills first, Driver and trades, Fresh start.
- Color, letter style, heading style and text size can be changed. A photo is off at first.
- "Results first" has room for three numbers, such as "38 people in my team". Without numbers the box disappears.
- **Files:** A4 PDF with real text, and **a Word file** made from what the person typed. The Word file is simpler than the PDF, so that it is easy to change. This is not PDF to Word: that stays out.
- It never asks for religion, tribe, marital status or an ID number, and says why.

Not in this version: cover letters, several CVs, help from AI.

### PDF tools

Five jobs: photos to one PDF, put pages in order (move, turn, delete), join files, split a file, and PDF to pictures.

- Photos: page size, margin, and 1, 2 or 4 on a page. Two on a page fits the front and back of an ID card. Photos are turned the right way up, made smaller, and the place where they were taken is removed.
- Big jobs show progress and a Cancel button.
- Locked, damaged and signed files each get their own message. The original file never changes.
- An opened PDF is never saved by the tool.

Not in this version: PDF to Word (tested on 25 December: good for plain letters, poor for designed pages), making files smaller, page numbers, signing, passwords, reading scans.

### Everything can be changed

People tap any text in the preview and its box opens. That covers names, dates and items, and also titles such as "Work", "Bill to" and "Quantity". "Put back" restores the first title. Extra lines such as "Order number" can be added.

Two things stay fixed. Totals and the amount in words follow from the prices. The small Corex line goes away only with an account.

### After a download

The page shows where the file is, a button to send it, and what people often do next. Below that is one quiet line to a Corex product: Corex Loyalty after a QR code, Finance Management after an invoice, the Business Hub after a PDF. After a CV there is no advertisement, only good luck. No pop-ups, and no tool is ever locked.

Only visits per page are counted, without cookies.

### Accounts

- **Without watermark:** name, email, a box for news that is empty at first, then a 6-digit code by email. The person lands on the same finished document.
- **Sign in:** only the email, then a code. A code is sent to any address, known or not, so nobody can find out who has an account. If the address is new, the page asks for the name after the code.
- Signed in for 90 days on that phone, also without internet. On a shared computer only until the browser closes.
- The account page shows, changes and deletes everything that is kept.
- **Corex Admin** gets a page "Corex Tools": search, first tool, said yes or no, a download as CSV that follows the filter, and delete. Each person who said yes has a personal stop link in the CSV, so any mail program can use it.

## 2. How it is made

### One drawing engine

The preview must be exactly what is downloaded. So each look is a small recipe, and one engine turns it into a list of drawing steps: this text here, that line there. The same list makes the preview, the PDF and the picture. There is no second version that could differ.

- The engine measures letters from the font files themselves, so lines break at the same place everywhere.
- Our own PDF writer puts real text and only the letters used into the file. The Word file and the SVG are written by our own code too.
- Letters: Inter, Plus Jakarta Sans and Source Serif 4, all with the free OFL license. They are font files, not code. The letters of Liberian languages work too, such as ɛ, ɔ, ŋ and ɓ. Only Inter has them all (checked), so a word that needs one is drawn in Inter, also in a title. A sign that no font has, such as an emoji, gives a clear message instead of an empty box.

The pictures sent with this plan were drawn from such recipes, so the idea is tried for the looks. The PDF writer is new work, and block 2 proves it before any tool depends on it.

### Two outside packages, only on the PDF pages

| Package         | Version | License    | Size   | For                                      |
| --------------- | ------- | ---------- | ------ | ---------------------------------------- |
| @cantoo/pdf-lib | 2.11.1  | MIT        | 251 KB | Join, split, turn and order pages        |
| pdfjs-dist      | 6.5.438 | Apache 2.0 | 513 KB | Small pictures of pages, PDF to pictures |

Already in Corex and used again: uqr (makes codes), jsqr (reads codes), Dexie (saves on the phone), Serwist (works without internet). No other package is added without asking.

### Used from Corex as it is

`packages/ui` for colors and components, `packages/core` for money and phone numbers, `packages/product` for the cookie secret and the camera parts, `packages/config` for the security headers, and the look of the Business Hub's calculators. Every shared file that gets an addition goes on a list in the handover.

## 3. The rules and how each is tested

"Unit" means a test of a plain function. "Browser" means a real browser at 360, 390, 768 and 1440 pixels. "Read back" means the finished file is opened again and checked.

### Every tool

- **TOOL-01** Nothing a person types or opens leaves the phone. Only signing up sends a name, an email address and the first tool used. See "How TOOL-01 is proven" below.
- **TOOL-02** Works on a cheap Android phone (360 pixels wide, 2 GB memory) and a slow line. Each tool loads only its own code. Browser: the size limits in section 5, with a slowed-down processor and network. A real cheap phone: the owner.
- **TOOL-03** A tool that was opened once also works without internet. Browser: the network is switched off, the page is opened again, and a document is made and downloaded.
- **TOOL-04** Work is saved while typing, and the page says so. "Clear everything" is always in sight. On a computer the page asks first whether it is shared. Browser: reload and find the work back; clear and find nothing in any storage of the browser; choose "shared" and find nothing written at all.
- **TOOL-05** The preview is exactly what is downloaded. Unit: both come from the same drawing steps. Browser: the PDF is turned into a picture and compared with the preview, for every look.
- **TOOL-06** Sharing uses the phone's own menu with the file itself. Where that is not possible there is a normal download and one line of explanation. Browser: both cases with a stand-in for the menu. Real WhatsApp: the owner.
- **TOOL-07** Errors say in plain English what to do next. Unit: every error code has a text with a next step.
- **TOOL-08** WCAG 2.2 AA, touch targets of 44 pixels, no sideways scrolling. Browser: `e2e/helpers.ts` on every page and state.
- **TOOL-09** A file someone opens is untrusted. SVG logos become pictures first, sizes are limited, and no text from a file is treated as code. Unit and browser: harmful logos, names with HTML, giant pictures, broken files.
- **TOOL-10** Money is counted in whole cents, and US and Liberian dollars are never added together. Unit.

### QR codes

- **TOOL-11** The finished picture is read back before a download, with colors, logo and poster. It must also be read when small, blurred, pale and slightly turned. The color must be dark enough against its background. Browser: all seven types, all 8 looks and the cards; the light yellow example must be refused.

### Invoices and receipts

- **TOOL-12** Sums and rounding are right, and the amount in words is right from 1 cent to 999,999,999.99 in both currencies. Unit: awkward amounts, thousands of random invoices checked with a second way of counting, and the words turned back into numbers.
- **TOOL-13** One tap makes a receipt that names its invoice. Browser and read back.

### CV

- **TOOL-14** The PDF is A4 with real text in the right order: name first, then each section with its own lines. Read back: all 16 looks with short, long and odd texts.
- **TOOL-15** No question about ID number, religion, tribe or marital status. Unit: a list of the fields. Browser: the page says why.

### PDF

- **TOOL-16** The limits for size and pages are set after tests. Above them a clear message, never a frozen page. Heavy work runs in the background, with progress and Cancel. Browser: files just below and above the limit, and a cancel in the middle. The starting limits are 50 MB, 200 pages and 40 photos.
- **TOOL-17** Locked, damaged and signed files get their own message, and a signed file asks first. Photos lose their place and turn the right way up. Read back: page count, page order, turned pages, and no place in the result.

### New rules

- **TOOL-18** Every text on a document can be changed, except totals, the amount in words and the Corex line. Unit: each text in the drawing steps names the box it comes from; a text without one fails the test.
- **TOOL-19** Every look holds with short, long and odd texts. Nothing is cut off, nothing overlaps, every item appears once, and totals never stand alone on a page. Unit: 12 invoice looks with 8 tables, 12 receipts, 16 CVs in three text sizes and 8 posters, each with three sets of texts. That is several hundred pages in one run.
- **TOOL-20** The Word file opens and holds every word in the right order. Read back, and opened with LibreOffice. Microsoft Word itself: the owner.
- **TOOL-21** A backup brings back exactly what was saved, never deletes anything, and refuses a wrong or harmful file. Unit and browser.
- **TOOL-22** Without an account every page of every file has the line, and it never covers text, an amount or the code. With an account it is nowhere. Read back: PDF, PNG, SVG and Word.
- **TOOL-23** A color that is too light to read is made darker, and the page says so. Unit.

### Accounts

- **ACC-01** Only name, email, the answer about news with its date, the dates and the first tool are stored. Database test: the list of columns.
- **ACC-02** Public sign-up in Supabase stays off. Accounts are tables of their own, used only by the server through functions, with a hashed secret in the cookie. Database test: a visitor and a signed-in admin of another kind cannot read or write them. Unit: only one file of the app may touch the database, and only the `tools_` functions.
- **ACC-03** Codes are stored hashed with a key only the server has, last 10 minutes, work once and stop after 5 wrong tries. One new code a minute, 5 an hour for one address, 20 an hour for one visitor. Database test of every limit, also with many tries at the same moment.
- **ACC-04** The answer, and the time it takes, is the same whether an address is known or not. Browser and unit.
- **ACC-05** The person can see, change and delete the account. Deleting removes it at once and signs out every phone. Encrypted backups keep a copy for up to 30 days, as for all Corex data, and the privacy page says so. Database test.
- **ACC-06** Tools may send 60 codes a day, so Corex's own emails always have room in the free 100. After that the page says so kindly, and downloading with the line still works. Browser and database test.
- **ACC-07** The line is added on the phone, so a technical person can remove it. That is accepted. A phone without internet keeps clean downloads after the account was deleted elsewhere, until it is online again.
- **ACC-08 (new)** One tap on the stop link ends the news, without signing in. A link opened by a mail program's checker does nothing by itself. Browser.
- **ACC-09 (new)** Names and email addresses never get into Corex Admin's activity log, which cannot be changed. Deleting and exporting are logged without them. Database test.

### How TOOL-01 is proven

Five layers, because one test alone can miss something.

1. **A browser test that watches everything.** It fills every box of every tool with secret marker words and opens files that contain markers. It then makes, previews, downloads and shares each kind of file, signed out and signed in. It records every request of the page and of the offline part: addresses, headers and contents. No marker may appear, also not encoded.
2. **A list of what is allowed.** After a tool has loaded, only three kinds of traffic may happen: Corex's own page files, the visit counter, and the account pages. Anything else fails the test, with or without a marker.
3. **The test is tested.** A planted leak must make it fail. Otherwise a broken test could look green.
4. **The browser is told to refuse.** The security headers let pages talk only to Corex Tools itself and the visit counter.
5. **There is nowhere to send it.** The server has no address that accepts a document. A test lists every address that takes data: only the account ones, with a limit of 4 KB. The strongest proof is simple: with the internet off, the whole job still works and gives the same file.

What a person typed is never put in the page address, because the visit counter sees addresses.

## 4. What is saved, cleared and backed up

| What                                              | Where          | How long                       |
| ------------------------------------------------- | -------------- | ------------------------------ |
| Unfinished work in every tool                     | On the phone   | Until cleared                  |
| Business details, logo, color, look, titles       | On the phone   | Until cleared                  |
| Invoices and receipts                             | On the phone   | Until deleted or cleared       |
| CV                                                | On the phone   | Until cleared                  |
| Wi-Fi password in a QR code                       | Not saved      | Only if the person asks for it |
| Opened PDFs and photos                            | Not saved      | Gone when the page closes      |
| Name, email, answer about news, dates, first tool | Corex database | Until the account is deleted   |

- **"Clear everything"** shows a list of what will go, offers a backup first, and then removes all of it, also what the account keeps on that phone. The person is signed out there. Downloaded files stay in Downloads.
- **Shared computer:** nothing is written at all, and closing the page ends everything.
- **Phones can clean up by themselves.** iPhones can delete a website's data after about a week without a visit. The tool asks the browser to keep it, shows the date of the last backup, and reminds people after 5 new documents.
- **The backup** is one file, `Corex-Tools-backup-2026-12-28.txt`, with documents, business details, CV and logo. It goes to the phone's Downloads or share menu, never to Corex. It can be read by anyone, so the page says "Send it only to yourself".
- **Putting back** first checks the whole file and shows "12 documents found, 3 are new". It adds what is missing, keeps the newer one of two versions, and never deletes.

## 5. How much a page may load

Measured on 25 December: the Business Hub's front page loads 374 KB on the first visit, and the website's front page 382 KB. These are the limits for a first visit, compressed as the browser receives it.

| Page                  | First visit | Later, only when needed                        |
| --------------------- | ----------- | ---------------------------------------------- |
| Home                  | 380 KB      |                                                |
| QR codes              | 420 KB      | 60 KB code reader, 100 KB for posters          |
| Invoices and receipts | 440 KB      | 150 KB font files at the first preview         |
| CV                    | 440 KB      | 150 KB font files, 60 KB for the serif looks   |
| PDF, choosing a job   | 380 KB      |                                                |
| Photos to PDF         | 400 KB      | No outside package                             |
| Order, join, split    | 400 KB      | 780 KB, once, when a file is opened (TOOLS-58) |
| PDF to pictures       | 400 KB      | 520 KB, once, when a file is opened (TOOLS-58) |

- **How it is measured:** a browser test opens each page with an empty memory, adds up every byte that arrives, and fails above the limit. It also fails if the home, QR, invoice or CV page loads any code of the PDF packages.
- **Speed:** with a processor six times slower than this computer, the preview must follow within a third of a second after typing stops.
- The second visit loads almost nothing, because the phone keeps the pages.
- If a limit turns out too strict, I tell the owner the number and the reason. I do not raise it silently.

## 6. Without internet

| Works                                               | Does not work                     |
| --------------------------------------------------- | --------------------------------- |
| Every tool that was opened once, with all its looks | A tool that was never opened      |
| Saving, previews, downloads, sharing                | Signing up, signing in, new codes |
| Clean downloads for signed-in people, up to 90 days | Changing or deleting the account  |
| PDF jobs, if one was opened before with internet    | Links to the website and the hub  |

The bar at the top says "No internet, still works". On a page that was never opened, a short page says what to do.

## 7. The skills I use, and why

Skills are written guides. They are not part of the product. I read each one again before its step. Corex's colors, components, the approved mock-up and the owner's words always win over a skill.

| Skill                         | When                     | Why                                                                                            |
| ----------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| `ui-ux-pro-max`               | Every block with screens | Checks forms, buttons and errors on phones against known good practice                         |
| `impeccable`                  | End of every screen      | A strict look at spacing, alignment and unfinished states                                      |
| `emil-design-eng`             | Blocks 3, 8 and 10       | How the edit box slides in, how buttons answer a tap, and when not to move anything            |
| `copywriting`                 | Blocks 4, 8, 10 and 12   | The words of each tool page, and the questions and answers                                     |
| `copy-editing`                | End of every block       | Short, plain English, without empty phrases                                                    |
| `vercel-react-best-practices` | Blocks 1 to 12           | Keeps pages light and quick, which cheap phones need                                           |
| `sharp-edges`                 | Blocks 2, 5 and 11       | Finds places where our own functions are easy to use wrongly: files, codes, cookies            |
| `insecure-defaults`           | Blocks 5 and 13          | Checks that a missing setting stops the app instead of opening a door                          |
| `supply-chain-risk-auditor`   | Blocks 11 and 13         | Checks the two PDF packages before they come in, and again at the end                          |
| `seo-page`, `seo-schema`      | Block 12                 | People must find each tool on Google: titles, descriptions, questions in the form Google reads |
| `seo-technical`               | Block 12                 | Checks that search engines can reach the pages, and that private pages stay out                |
| `code-review`                 | End of every block       | A second look for mistakes before the commit                                                   |
| `differential-review`         | Block 13                 | A security review of all changes together, above all in shared code                            |
| `fp-check`                    | Block 13                 | Proves that a finding is real before I call it a fault                                         |
| `variant-analysis`            | After every real fault   | Looks for the same fault elsewhere                                                             |
| `pdf`, `docx`                 | Blocks 2, 10 and 11      | Only to open finished files and check them. Nothing from them goes into the app.               |

**Left out, and why**

- `frontend-design` and `design-taste-frontend` look for a new style. The style is already approved.
- `animate` and `review-animations`: the tools hardly move, and `emil-design-eng` covers the few moments that do.
- `seo`, `seo-audit`, `seo-local` and `seo-content` are for a whole website, not for eight pages.
- `xlsx` and `microsoft-excel`: there is no Excel file. The list for the newsletter is a plain CSV.
- `caveman` is for chat only.

No new skill is installed.

## 8. The blocks

Each block is finished, tested, committed and pushed to `claude/tools` before the next. Rules and sums come first as plain functions with tests, then the screens. After each block, one line goes into `PROGRESS.md`, and decisions go into `docs/decisions.md` as TOOLS-1, TOOLS-2 and so on.

1. **The app and its guards.** `apps/tools` with header, footer, the bar with "Clear everything", the offline part, saving on the phone, and the shared-computer question. The tests for TOOL-01, sizes and offline exist from the first day.
2. **The drawing engine.** Preview, PDF, PNG and SVG from one list. Fonts, line breaks, pages, the watermark.
3. **QR codes.** Seven types, colors, logo, the check that the code can be read, PNG and SVG.
4. **Posters, cards and the home page.** 8 looks, table cards, editing by tap. Then pictures and a short list to try on the owner's phone.
5. **Accounts, the inside.** One Corex Admin migration (the next free number after merging `main`, today 0019), codes, limits, emails.
6. **Accounts, the outside.** Sign-up on the download page, clean downloads, the account page, the stop link, the list in Corex Admin. **From here it can go online.**
7. **Invoices, the sums.** Totals, rounding, words, invoice to receipt, saved documents, backup.
8. **Invoices and receipts, the screens.** Form, 12 looks, 8 tables, receipts, two on a page, the list.
9. **CV, the form.** Ten steps, help, warnings, moving and hiding.
10. **CV, the looks.** 16 looks, letter and heading styles, the Word file.
11. **PDF tools.** Packages checked first, then photos, order, join, split, pictures, and the limits.
12. **Found and linked.** Merge `main` first. Search titles, questions and answers, share pictures, a privacy page, links from the website and the Business Hub and back.
13. **Audit and handover.** Try to break everything, fix it, `docs/audits/tools.md`, merge `main` again, full checks, one message to paste into the other session.

I never merge, open a pull request, run a workflow, or change Vercel, Supabase or Cloudflare.

## 9. Risks

- **Real phones.** This session has no real phone. A slowed-down browser is close, but memory on a 2 GB phone, WhatsApp sharing and printing need the owner's phone. The PDF limits stay careful until then.
- **Old browsers.** Very old Android browsers may not run the PDF pages. They get a clear message, and the other tools still work.
- **Saved work can be lost** when a browser is cleaned or a phone is lost. The backup and its reminder are the answer. Saving on Corex's side would break the promise.
- **Misuse.** Someone can make a false invoice, as with any word processor. The small line says "Made with", the page says Corex checks nothing, and no look copies a bank or a mobile money company.
- **Too many emails.** A busy day can use up the 60 codes. People can still download with the line. More would cost about $20 a month at Resend; the owner decides if that day comes.
- **The database key.** The server of Corex Tools needs a key to the database that also holds Corex Admin, as the website does today. It is used in one file and only for the `tools_` functions, a test guards that, and the key never reaches a phone.
- **36 looks are a lot to keep right.** That is why TOOL-19 checks all of them at every change.
- **Harmful PDF files.** Both packages read files made by strangers. They run only on the phone, in the background, with scripts in files switched off.

## 10. Open decisions

I go on with the first choice unless the owner says otherwise.

1. **Codes a day:** 60 of the free 100. The other 40 stay for Corex Admin.
2. **Accounts nobody uses:** deleted after 2 years without a sign-in, after one email. Keeping them forever is possible, but holds personal data without a reason.
3. **The CV as a Word file** stays in, because it was part of the last question and is not PDF to Word. It can be left out by itself.
4. **When to go online:** after block 6 with QR codes, or when all tools are finished. My advice is after block 6.
5. **The web address** tools.corexlr.com, and the sender of the codes, for example `tools@corexlr.com`. Only the owner can set these up.

What the app needs at the end, names only: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TOOLS_SCHEMA`, `TOOLS_SECRET`, `TOOLS_DAILY_CODES`, `RESEND_API_KEY`, `TOOLS_MAIL_FROM` and `NEXT_PUBLIC_CF_ANALYTICS_TOKEN`.
