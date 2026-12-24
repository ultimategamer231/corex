# Corex Business Hub: the build plan

**Status: waiting for the owner's approval.** Written 24 December 2026. Nothing is built yet.

The mock-up (8 computer screens, 7 phone screens) is on the owner's private canvas, "Corex
Business Hub mock-up". The ideas come from the owner's content and growth plan.

## 1. In short

- The hub is its own place at **corexlr.com/hub**, with its own menu, search and footer. It has
  the same colors, fonts and logo as the website.
- The first release has nine tools: three Excel templates, three guides, two calculators and one
  handbook.
- Seven tools are free, with no account and no email needed. Two cost $9 and are ordered on
  WhatsApp.
- The work is nine blocks, H1 to H9, on the branch `claude/business-hub`. Nothing goes live
  until you approve the launch after H9.

## 2. What is in the first release

| Tool                                       | Type       | Price | Address                        |
| ------------------------------------------ | ---------- | ----- | ------------------------------ |
| Tuition and arrears tracker                | Template   | Free  | `/hub/tuition-tracker`         |
| Susu contribution tracker                  | Template   | Free  | `/hub/susu-tracker`            |
| Multi-currency cashbook                    | Template   | $9    | `/hub/multi-currency-cashbook` |
| How to maintain a USD and LRD cashbook     | Guide      | Free  | `/hub/usd-and-lrd-cashbook`    |
| How to start and manage a susu business    | Guide      | Free  | `/hub/start-a-susu-business`   |
| How schools can improve tuition collection | Guide      | Free  | `/hub/tuition-collection`      |
| Loan repayment calculator                  | Calculator | Free  | `/hub/loan-calculator`         |
| Managed or Handover cost calculator        | Calculator | Free  | `/hub/plan-cost`               |
| The Complete Susu Business Handbook        | Handbook   | $9    | `/hub/susu-business-handbook`  |

Also in this release: the "Business Hub" item in the website's menu and footer, a band on the
homepage, email sign-up, and small changes on the Contact, Pricing, Terms and Privacy pages.

### Left out on purpose

- Online payment, a shopping cart, customer accounts and automatic delivery of paid files.
- The other articles, templates, handbooks and calculators in the growth plan, and the $29
  Starter Kit. We add them later, best sellers first.
- FundFlow, StayDesk and StockFlow. The hub does not mention them until they exist.
- Selling on Gumroad, Etsy or other marketplaces.
- Comments, ratings and reader accounts.

`docs/SPEC.md`, Section 13, rules out a blog and online payments on the website. The guides are
a change to that rule, and your approval of this plan allows it. Online payment stays out:
ordering is a WhatsApp chat, not a checkout.

## 3. How visitors find their way

1. **One menu, four words:** Templates, Guides, Calculators, Handbooks. The current one is
   underlined. Search and a link back to the Corex website sit on the right.
2. **Two ways in on the hub's front page:** by job ("What do you need to keep track of?") and by
   type ("All the tools"). Search covers both and understands other words for the same thing, so
   "school fees" finds the tuition tracker.
3. **Short, flat addresses:** `/hub/loan-calculator`, never `/hub/calculators/finance/loan`. An
   address is never changed after launch. If one must change, the old one forwards to the new.
4. **A trail at the top of every page:** Business Hub / Templates / Tuition and arrears tracker.
5. **One next step per page:** a guide leads to its template, a template leads to the matching
   demo. No page lists everything Corex sells.
6. **Room to grow:** when a type has more than about six tools, it gets its own list page, for
   example `/hub/templates`. The menu stays the same.

## 4. How it is built

### One list drives everything

`apps/web/content/hub/tools.ts` holds one entry per tool: address, type, title, one-line
description, price, search words, jobs, related tools, matching demo and dates. The front page,
search, menu counts, trail, "Read next", homepage band, sitemap and `llms.txt` all read it.
Adding a tool later is one entry plus its page. A test fails if an entry points to a page, file
or related tool that does not exist.

### Where things live

| Part                  | Place                                                                         |
| --------------------- | ----------------------------------------------------------------------------- |
| Pages                 | `apps/web/app/hub/page.tsx`, `apps/web/app/hub/[slug]/page.tsx`               |
| Text of the guides    | `apps/web/content/hub/guides/*.mdx`, read like the use cases in `lib/work.ts` |
| Hub screens and parts | `apps/web/components/hub/*`                                                   |
| Calculator formulas   | `apps/web/lib/hub/loan.ts` and `plan-cost.ts`, plain functions with tests     |
| Free files            | `apps/web/public/hub/*`                                                       |
| Paid files            | Never in this repository (see below)                                          |

- **Header and footer.** Today the root layout puts the website's header and footer on every
  page. A small switch there shows the hub's own ones on `/hub` addresses. This leaves the
  existing pages where they are, which keeps clashes with the hospital branch small.
- **Speed.** Guides, templates and the handbook page are plain ready-made pages. Only search, the
  job tabs, the calculators and the email form run code in the browser.
- **No new packages** on the website.

### Paid files need a private place

**The Corex repository is public: anyone can read it.** If the paid cashbook or the handbook were
stored in it, they would be free for everyone.

So I propose one new **private** GitHub repository, `corex-hub-files`. It holds the scripts that
make the Excel files, their tests, the text of the handbook and the finished files. Only the free
files and the free sample chapter are copied to the website.

You keep the two paid files on your phone or computer and send them in the WhatsApp chat. A test
in the public repository fails if a paid file is ever added to it.

### Database

One new table for email sign-ups, in the website's own database: email, the date they agreed, the
exact words they agreed to, whether they confirmed, and the date they stopped. Only the website's
server can read or write it. Nothing in the existing tables changes. It is a new migration,
`packages/db/web/migrations/0002_hub_subscribers.sql`.

## 5. The blocks

Every block ends with the full checks: formatting, types, unit tests, build, database tests, and
browser tests at 360, 390, 768 and 1440 pixels wide. Each new page gets the accessibility scan,
the 44-pixel touch check and the no-sideways-scroll check. One commit per block.

### H1. The hub itself

- The list of tools, the hub's header, phone menu and footer.
- The front page: opening, jobs, all tools with search, loan calculator, handbook band, software
  section.
- "Business Hub" in the website's menu and footer, and the homepage band "Not ready for software?
  Start here."
- Titles, descriptions, share pictures, trail labels for Google, sitemap and `llms.txt`.

**Done when:** every menu item, tab, search and link works with a mouse, a finger and only a
keyboard. The website's menu still fits on one line at 1024 pixels with the new item.

### H2. The two calculators

- **Loan:** USD or LRD, reducing balance or flat interest, up to 60 months, a table of every
  payment, a print view, and the difference between the two kinds of interest.
- **Managed or Handover:** the prices come from the Pricing page's own file, so the two can never
  disagree. Visitors type their own hosting and support costs.

**Money rules:** amounts are worked out in whole cents. The last payment carries the rounding, so
the table adds up exactly to the total. For example, $500 at 3% over 6 months is five payments of
$92.30 and a last one of $92.29.

**Done when:** the formulas pass tests against figures worked out separately, including 0%
interest, one month, 60 months, blank boxes, letters and very large amounts.

### H3. Excel kit and the tuition tracker

- The private repository, and the shared parts of every workbook: Start Here, Settings,
  Transactions, Dashboard, Reports, Upgrade.
- Marked boxes to type in, protected formulas, drop-down lists, warnings for wrong entries,
  sample data that is easy to clear, and reports that print on A4. No macros.
- The tuition and arrears tracker and its page. The page and the file both warn that student
  records are private.

**Done when:** the workbook is tested with wrong entries, empty rows, a receipt number used
twice, wrong dates and 2,000 payments, and its totals match a separate calculation. The page
makes no claim about Google Sheets or older Excel unless that was tested.

### H4. The susu tracker and the cashbook

- **Susu tracker:** members, weekly or daily contributions, late payments and the payout order.
- **Cashbook:** separate USD and LRD balances that are never added together, exchanges recorded on
  both sides, a daily cash count and a monthly report.
- The cashbook's page, with "Order on WhatsApp" and the order already written in the message.

**Done when:** both pass the H3 tests, and the paid file is not in the public repository or
reachable at any web address.

### H5. The three guides

- 800 to 1,800 words each, in plain English, with worked examples and a table of contents.
- No invented statistics, customers or laws. Where rules may apply to a susu or a school, the
  guide says who to ask.
- Each guide follows the growth plan's list of claims never to make.

**Done when:** you or your reviewer has read and approved each guide. The website refuses to
build if a guide still has a [PLACEHOLDER] in it.

### H6. The handbook

- Eight chapters, about 25 to 60 pages: rules to agree first, one full worked round, late
  payments, safe cash handover, and forms to print.
- Cover, clickable contents, readable on a phone and printable on A4.
- One free sample chapter on the website, and the page with "Order on WhatsApp".

**Done when:** every example's numbers are checked, every link works, it has been read on a phone
and in print view, and your reviewer has approved it.

### H7. Email sign-up

- An optional box with an unticked "Yes, Corex may email me" box. Downloads never depend on it.
- A confirmation email with one link, so nobody can sign up someone else.
- A stop link in every email. It works with one click and deletes the address.
- Limits against robots: a hidden field and 5 tries an hour from one connection, like the quote
  form.
- One command that prepares an email about a new tool. It shows who will get it and sends nothing
  until you say yes.

**Done when:** sign-up, confirm, stop, repeat sign-up, wrong links and too many tries are all
tested, and the database tests prove that visitors cannot read the list.

### H8. Small changes on other pages

- **Contact:** working hours and reply times.
- **Pricing:** the "Not sure which plan costs less?" card, and one list of ways to pay that
  matches the Terms.
- **Terms:** a section for files: who may use them, what is not allowed, and the 7-day rule.
- **Privacy:** a section about the emails people agreed to.

**Done when:** Pricing, Terms and the hub say the same thing, and a test keeps them the same.

### H9. Audit and launch

- A security and quality audit, written up in `docs/audits/business-hub.md`: the email form, the
  confirm and stop links, paid files, personal data and page speed.
- Bring in the latest `main`, run every test again, and send you a preview link and screenshots.
- After your approval: pull request, merge, database update, and a check of the live pages and one
  test order.

## 6. What you need to give, and by when

| What                                                                                | Needed for |
| ----------------------------------------------------------------------------------- | ---------- |
| Yes to the private repository `corex-hub-files`                                     | H3         |
| Names of the author and the reviewer to show on guides                              | H5         |
| Someone who knows susu well, and an accountant, to check the text and numbers       | H5, H6     |
| Working hours, reply time and how fast a paid file is delivered                     | H8         |
| The mobile money number, for your reply in WhatsApp. It is not shown on the website | Launch     |
| Approval of the final text of the Terms and Privacy sections                        | Launch     |

Building does not wait for these. Missing details stay as [PLACEHOLDERS], and the launch waits
until they are filled in.

## 7. Choices I made for you

| Choice                                                                             | Why                                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Tuition and susu trackers are free                                                 | They bring schools and collectors to Corex                         |
| The cashbook is **$9**. Please confirm: prices are yours to set                    | Your plan suggests $5 to $12 for a professional template           |
| **7 days** to report a broken or wrong file, then we fix or refund. Please confirm | Buyers cannot open the file before they pay                        |
| A buyer may use a file inside their own organization, not resell it                | The same rule as the Handover license                              |
| The Managed or Handover calculator lives in the hub, linked from Pricing           | One address, found from both sides                                 |
| Confirmation email before anyone joins the list                                    | Protects people, and keeps our emails out of spam                  |
| All nine tools launch together                                                     | A hub with two tools looks empty, and we never write "coming soon" |

## 8. Risks

| Risk                                           | What we do                                                                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A wrong number in a workbook or calculator     | Tests against separate calculations, then your accountant's check                                                                                                               |
| Buyers share a paid file                       | It will happen sometimes. The price is low, and the terms are clear. No locks that annoy honest buyers                                                                          |
| WhatsApp orders wait too long                  | The page states a delivery time you can keep                                                                                                                                    |
| Clashes with the hospital branch               | It changes the header, footer, pricing and legal files too. Our changes there are small and come in H1 and H8. Whichever branch reaches `main` second brings in the other first |
| Text that promises something Corex does not do | The list of claims never to make, and your review                                                                                                                               |
| Few visitors at first                          | Search labels, links from the homepage, and sharing each guide in WhatsApp groups                                                                                               |

## 9. How we know it works

Look at these after 30 and 90 days: visits to each tool (the cookie-free counter the website
already has), WhatsApp orders, email sign-ups, and quote requests that started in the hub. The
counter counts pages, not downloads. The next tools are chosen from what people really use.

## 10. Details: the pages

**Hub front page (`/hub`), top to bottom**

1. Opening: "Know where the money went.", with "Browse the tools" and "Work out a loan".
2. "What do you need to keep track of?": Susu money, US and Liberian dollars, School fees. Each
   job shows its workbook and its matching guide, template or handbook.
3. "All the tools": search, then Templates, Guides, Calculators and Handbooks. Each tool shows its
   name, one line and its price. Search says how many tools it found, and offers a way back when
   it finds none.
4. The loan calculator as one sentence: "Borrow $500 at 3% a month, and pay it back over 6
   months." The three numbers can be changed on the spot.
5. The handbook, with "Look inside" and "Free sample chapter".
6. "When a spreadsheet is no longer enough": the Finance demo.
7. Email sign-up, then the hub footer.

**Every tool page**

| Page       | What it shows, in order                                                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Template   | What it does, download or order button, sample sheets to look through, what it checks for you, the matching demo, a privacy note where needed, link to the terms |
| Guide      | Title, author, reviewer and date, contents list, the text with examples, its template, the matching demo, "Read next"                                            |
| Calculator | The boxes and the answer together, a table with every row, limits of the estimate, what to read next                                                             |
| Handbook   | Cover, price and order button, three sample pages, chapter list, how ordering works, sharing and refunds                                                         |

**Phone:** the same order in one column. The menu opens a list with the number of tools in each
type, "Corex website" and "WhatsApp us".

## 11. Details: the three workbooks

All three have the same six sheets, so someone who knows one can use the others.

| Sheet        | Tuition and arrears tracker (free)                            | Susu contribution tracker (free)                                                 | Multi-currency cashbook ($9)                                                         |
| ------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Start Here   | Five steps, color key, how to clear the sample data           | The same                                                                         | The same                                                                             |
| Settings     | School name, term, currency, classes, fee for each class      | Group name, amount, currency, daily or weekly, start date, members, payout order | Business name, opening balance in USD and LRD, categories                            |
| Transactions | Student, class, date, receipt number, amount, how it was paid | Member, date, amount, who collected it                                           | Date, description, category, USD in or out, LRD in or out, rate used for an exchange |
| Dashboard    | Fees, paid and still owed, for each student and each class    | Who has paid, who is late, total collected, whose turn is next                   | Balance left in each currency, daily cash count and the difference                   |
| Reports      | One-page arrears list for the principal                       | One-page record to show the members                                              | Monthly report, each currency on its own                                             |
| Upgrade      | When software helps, with a link to the School demo           | Link to the on-request page                                                      | Link to the Finance demo                                                             |

**What each one warns about**

- **Tuition:** a receipt number used twice, a student who is not on the list, a payment above what
  is owed, a missing or impossible date.
- **Susu:** a member paying twice for the same day or week, a payment by someone who is not a
  member, two members with the same payout turn.
- **Cashbook:** a balance below zero, an exchange with only one side filled in, a cash count that
  does not match.

**Protection:** formulas are locked so that a wrong click cannot break them. The lock has no
password, because it stops accidents, not people. Nothing in a file connects to the internet or
sends data to Corex.

## 12. Details: the calculators

**Loan repayment**

| Kind of interest | How it is worked out                                           | $500 at 3% a month for 6 months |
| ---------------- | -------------------------------------------------------------- | ------------------------------- |
| Reducing balance | Interest each month only on what is still owed; equal payments | $92.30 a month, $53.79 interest |
| Flat             | Interest each month on the full first amount                   | $98.33 a month, $90.00 interest |

It leaves out fees, late charges and insurance, and says so. It is an estimate, not an offer:
Corex does not lend money.

**Managed or Handover**

- Managed: the first-year fee, then the renewal for each further year.
- Handover: the one-time fee, plus the visitor's own yearly costs for hosting and support.
- From 1 to 7 years, for High School, College, Clinic and Finance.
- Example: High School over 3 years, with $240 hosting and $300 support a year. Managed costs
  $2,700 and Handover $4,120. The two yearly amounts are examples the visitor changes, not Corex
  prices.
- The page also shows when Handover is the cheaper choice. It must be fair, or nobody trusts it.

## 13. Details: the guides and the handbook

**Guides: the outline of each**

- **How to maintain a USD and LRD cashbook:** why one total does not work; give each currency its
  own columns; record an exchange on both sides; count both drawers every day; close the month.
  Leads to the cashbook.
- **How to start and manage a susu business:** what a susu is; rules to agree before the first
  payment; choosing members and the payout order; recording every contribution; late payments;
  handing over cash safely. Leads to the free susu tracker, then the handbook.
- **How schools can improve tuition collection:** one list of who owes what; a receipt for every
  payment; matching receipts with the bank and mobile money; reminding parents with respect; a
  weekly check by the principal. Leads to the tuition tracker, then the School demo.

**The Complete Susu Business Handbook: the chapters**

1. What a susu is, and what can go wrong
2. Rules to agree before the first contribution
3. Choosing members and setting the order of payouts
4. Collecting and recording every contribution
5. Late payments and members who leave
6. Handing over cash safely
7. Showing members their record
8. Forms you can print and use

I suggest chapter 2 as the free sample, because a group can use it the same day.

**How the text is made:** Claude writes a draft, checks every number and lists every claim that
needs a source. Your reviewer corrects it. You approve it. Only then does it go on the website.

## 14. Details: ordering and email

**An order, step by step**

1. The buyer presses "Order on WhatsApp". WhatsApp opens with the message written: the name and
   price of the file, "My name:" and "I will pay by: Orange Money / MTN Mobile Money".
2. You reply with the mobile money number.
3. The buyer pays and sends the transaction ID.
4. **You check that the money arrived in your own account.** Do not rely on a screenshot, which
   can be faked.
5. You send the file and a receipt in the same chat.

I will write the replies for steps 2 and 5, ready to save as quick replies in WhatsApp Business.
Corrected versions are free for buyers, so keep a simple list of who bought what.

**The emails**

| Email          | When                         | What it says                                  |
| -------------- | ---------------------------- | --------------------------------------------- |
| Please confirm | Right after someone signs up | One link to confirm. No reply means no emails |
| A new tool     | When you approve one         | One tool, one link, and a link to stop        |

Addresses that are not confirmed within 7 days are deleted.

## 15. Details: undoing it

- The hub is separate from the products. If something goes wrong, the previous version of the
  website can be put back without touching the demos, client systems or their data.
- The new table can stay unused; removing the hub does not need a database change.
- A wrong file is replaced at the same address, with the version and date written on its Start
  Here sheet. You then send the corrected version to the people who bought it.
