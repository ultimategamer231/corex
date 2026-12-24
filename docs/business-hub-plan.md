# Corex Business Hub: the build plan

**Status: approved by the owner on 24 December 2026.** Built on `claude/business-hub`. Version 2: files are managed in Corex Admin, and there is no private repository. The mock-ups are on the owner's private canvas.

## 1. In short

- The hub is its own place at **corexlr.com/hub**, with its own menu, search and footer. It has the same colors, fonts and logo as the website.
- **First release: eight tools.** Three Excel templates, three guides and two calculators.
- Seven are free, with no account and no email. The cashbook costs $9 and is ordered on WhatsApp.
- The owner publishes, edits, sells and deletes the files in **Corex Admin**.
- Nothing goes live from this branch. When B8 is done, another session verifies, opens the pull request and merges.

## 2. What is in the first release

| Tool                                       | Type       | Price | Address                        | Kept in |
| ------------------------------------------ | ---------- | ----- | ------------------------------ | ------- |
| Tuition and arrears tracker                | Template   | Free  | `/hub/tuition-tracker`         | Admin   |
| Susu contribution tracker                  | Template   | Free  | `/hub/susu-tracker`            | Admin   |
| Multi-currency cashbook                    | Template   | $9    | `/hub/multi-currency-cashbook` | Admin   |
| How to maintain a USD and LRD cashbook     | Guide      | Free  | `/hub/usd-and-lrd-cashbook`    | Code    |
| How to start and manage a susu business    | Guide      | Free  | `/hub/start-a-susu-business`   | Code    |
| How schools can improve tuition collection | Guide      | Free  | `/hub/tuition-collection`      | Code    |
| Loan repayment calculator                  | Calculator | Free  | `/hub/loan-calculator`         | Code    |
| Managed or Handover cost calculator        | Calculator | Free  | `/hub/plan-cost`               | Code    |

Also: "Business Hub" in the website's menu and footer, a band on the homepage, and small changes on the Contact, Pricing, Terms and Privacy pages.

**Second release, after the first is live:** B9 the susu handbook and B10 email sign-up. The first release shows no trace of them.

**Left out:** online payment, a cart, customer accounts, marketplaces, comments and ratings. Ordering is a WhatsApp chat, not a checkout. The hub never mentions a product that does not exist.

## 3. How visitors find their way

1. **One menu, three words:** Templates, Guides, Calculators. The current one is underlined. Search, "Try a demo" and a link to the Corex website sit on the right.
2. **Two ways in:** by job ("What do you need to keep track of?") and by type ("All the tools"). Search covers both and knows other words for the same thing.
3. **Short, flat addresses.** An address never changes after a tool is published, and is never used again for another tool.
4. **A trail at the top of every page:** Business Hub / Templates / Tuition and arrears tracker.
5. **One next step per page:** a guide leads to its template, a template leads to the matching demo.

## 4. How it is built

- **Two sources, one list.** Guides and calculators are entries in `apps/web/content/hub/`. Templates and handbooks come from Corex Admin's database. `apps/web/lib/hub/` joins them for the front page, search, menu, sitemap and `llms.txt`.
- **Always there.** Pages are ready-made and refreshed within 5 minutes. If the database does not answer, visitors keep the last good page. The website also builds without a database.
- **Own header and footer.** A small client component picks them by address. The existing pages stay where they are.
- **Formulas** are plain functions with tests, in whole cents: `apps/web/lib/hub/loan.ts` and `plan-cost.ts`.
- **No new packages** in `apps/web`.
- **The repository is public.** No workbook is committed, free or paid, and no text or script of a paid one.

### Corex Admin

Migration `packages/db/admin/migrations/0018_hub.sql`: `hub_tools`, `hub_files` (versions, one current), `hub_pictures` (up to four), `hub_orders`, `hub_links` (only a hash of each secret), daily download counts without personal data, and a private bucket `<schema>_hub`. Every business table is in the activity log.

| Rule                     | How it works                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| HUB-R1 Publishing        | Needs a file, title, one line, description and one picture. Admin says what is missing          |
| HUB-R2 The address       | Fixed after the first publishing, never used again                                              |
| HUB-R3 Deleting          | Hide first, then confirm. A tool that was sold can only be hidden                               |
| HUB-R4 File checks       | The server checks type, size and real content. No macros, no `.xlsm`, no links to other files   |
| HUB-R5 Paid files        | Never a public address. A guess, an old link, a draft and a hidden tool give nothing            |
| HUB-R6 Free files        | `/hub/download/<address>` counts the download and forwards to a link that ends after 10 minutes |
| HUB-R7 Orders            | One mobile money reference, one order. The link works 7 days and 5 downloads                    |
| HUB-R8 New link          | Making a new link stops the old one                                                             |
| HUB-R9 Corrected version | A list of all buyers, with a button to send each a new link                                     |
| HUB-R10 Refund           | "Refunded" with a reason stops the link. The owner sends the money back                         |

## 5. The blocks

| Block  | What                                                                                 | Done when                                                                                                    |
| ------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| **B1** | The hub: list of tools, header, footer, front page, search, menu item, homepage band | Every link, tab and search works with mouse, finger and keyboard, and the website's menu fits at 1024 pixels |
| **B2** | Loan calculator, and Managed or Handover calculator for every product with a price   | The results match separately worked figures, and the Pricing page reads the same as before                   |
| **B3** | Business Hub in Corex Admin                                                          | Every rule above has a test, as a visitor, a signed-out person and an admin                                  |
| **B4** | Shared Excel parts, tuition and arrears tracker                                      | Totals match a separate calculation, and every sheet and print view was looked at                            |
| **B5** | Susu tracker and multi-currency cashbook                                             | The same                                                                                                     |
| **B6** | The three guides                                                                     | Every number is checked. The release build refuses a guide with a `[PLACEHOLDER]`                            |
| **B7** | Contact, Pricing, Terms and Privacy                                                  | They agree with each other and with the hub                                                                  |
| **B8** | Audit, fixes and handover                                                            | `docs/audits/business-hub.md` is written                                                                     |

## 6. The calculators

**Loan repayment.** Up to 60 months, in USD or LRD. The last payment carries the rounding, so the table adds up exactly.

| Interest         | How it is worked out                  | $500 at 3% a month for 6 months               |
| ---------------- | ------------------------------------- | --------------------------------------------- |
| Reducing balance | Each month only on what is still owed | $92.30 a month (last $92.29), $53.79 interest |
| Flat             | Each month on the full first amount   | $98.33 a month (last $98.35), $90.00 interest |

It leaves out fees, late charges and insurance, and says so. It is an estimate, not an offer: Corex does not lend money.

**Managed or Handover.** Every product in `content/pricing.ts`, 1 to 7 years. Managed is the first-year fee plus the renewals. Handover is the one-time fee plus the visitor's own costs. It also shows when Handover is cheaper. For Hospital & Clinic Management it says that the chosen features are quoted separately.

## 7. The workbooks

Seven or eight sheets each. "Start Here" explains the file and has links that select the example so it can be deleted. Typing boxes are marked, formulas are locked without a password, and nothing connects to the internet. The Excel file itself is the master: later the owner downloads it from Admin, edits it in Excel and uploads the new version.

- **Tuition and arrears tracker:** each class fee and each payment has its own currency. USD and LRD stand side by side and are never added. It uses the School product's words: ABC, K-I, K-II, Grade 1 to Grade 12, Finance Admin. It lists late payments and prints a statement for one student.
- **Susu contribution tracker:** daily, weekly, two-weekly or monthly contributions, who is late, whose turn is next, and what should be in the box. One file has one currency.
- **Multi-currency cashbook:** a balance for each currency, exchanges on one line with both sides, a daily count, and reports for a month and a year.

The finished files go to the owner in the chat. The owner uploads them in Admin after the release.

## 8. An order, step by step

1. The buyer presses "Order on WhatsApp" and pays by mobile money.
2. The owner checks that the money arrived in their own account. A screenshot can be faked.
3. The owner fills in "New order" in Admin and presses "Send on WhatsApp".
4. The buyer opens the link and presses Download.

**Settled by the owner:** the cashbook costs $9, and buyers have 7 days to report a broken or wrong file.

**Also settled (24 December 2026):** the office is open Monday to Saturday, 9:00 to 18:00. Messages are typically answered within 1 hour, day and night. A paid file is sent within 3 hours after the money arrives. Foday M. Kabah and Emmanuel K. Sackie write the guides, and each checks what the other wrote.
