# Audit and handover of the Corex Business Hub (blocks B1 to B8)

Date: 24 December 2026. Branch: `claude/business-hub`, with `main` at `fc93416` merged in. Nothing was merged into `main`, no pull request was opened, no GitHub workflow was started by hand, and nothing was changed in Vercel, Supabase or Cloudflare.

## Result

No way was found to get a paid file without a valid personal link. Three weak points and one fault were found in this audit, and all four are fixed with a test. **Before the merge, the owner must give the open names and times (part 6): the release build of the website stops while one is missing.**

## 1. What was built

- **B1** The hub at `/hub` with its own header, footer, search and "not found" page. Menu and footer links, a band on the homepage, sitemap and `llms.txt`.
- **B2** Loan repayment calculator, and Managed or Handover cost calculator.
- **B3** Business Hub in Corex Admin (SPEC-ADMIN 8.3, migration `0018_hub.sql`): tools, versions, pictures, orders, personal links, refunds, hide and delete. On the website: file pages, free downloads, personal links and previews.
- **B4 and B5** Three workbooks: tuition and arrears tracker, susu contribution tracker, multi-currency cashbook. They were sent to the owner in the chat and are not in the repository.
- **B6** Three guides, with every sum tested.
- **B7** Contact, Pricing, Terms and Privacy.
- **B8** This audit.

**Left out, as decided:** the susu handbook (B9) and email sign-up (B10). The first release does not mention them. Also left for later: the church offering count sheet, the stamp card cost calculator and the front-desk cash checklist.

## 2. Security findings and fixes

1. **A workbook could hide forbidden words from the upload check** (minor). The check looks for formulas that use the internet. A formula written as CDATA, split by a comment, or spelled with an entity passed, and so did a file with two parts of the same name. Only a signed-in admin can upload, so the risk was a prepared file from somebody else. Such files are now refused. `packages/core/src/hub-file.ts`, `xlsx-read.ts`.
2. **The same in a PDF** (minor), found by looking for the same mistake elsewhere: a packed part with its name written in numbers, or behind a very long header, was not opened. Fixed in the same file.
3. **Test files could show on the live website** (minor) if someone set `HUB_STORE=memory` in production. The setting is now ignored there. `apps/web/lib/hub/store.ts`.
4. **A failed clean-up stopped the day's reminders** (important, not security). The daily job removes old buyers' details. If that failed, the phone message and client emails of that day were never sent, because the job does not repeat them. The older clean-up of quote requests had the same fault. Both now report the failure after the reminders. `apps/admin/lib/daily-job.ts`.

**Checked, and held**

- A paid file gives nothing for a guessed address, an old, used, expired, replaced or refunded link, a draft, a hidden tool, and a tool that was free before. Each has a database test as a visitor, a signed-out person and an admin.
- Pressing Download many times at the same moment never gives more than five files.
- The website's server can call functions only. It cannot read the tables. Visitors have neither.
- The database keeps only a fingerprint of a personal link. The visitor counter is off on pages whose address is a secret, and those pages send no referrer.
- Buyers' names and numbers do not get into the activity log.
- One payment reference makes one order, however it is written, also when two people save at once.
- Files are in a private bucket. A checked file cannot be replaced through its old upload link.
- No outside package was added. `pnpm audit` lists nothing.

**Known limits**

- A buyer can pass the file on after downloading. There is no copy protection.
- A person who pays once for two paid tools needs two references. There is one paid tool today.
- Free downloads are limited to 120 an hour for each internet connection.
- After a change in Admin, the first visit can still show the old page. The next one shows the new page. A picture of a hidden tool can stay in the picture cache for some hours.
- `LEAD_STORE=memory` in production would keep quote requests in memory only. That is older code and was not changed.
- Two early versions of the plan are in this branch's history, in public. They name three products that do not exist yet (only to say that the hub must not mention them), a $29 starter kit that was left out, and which visits to look at after 30 and 90 days. History cannot be rewritten. No workbook, private detail, sales target or key is in it.

## 3. Test results

All on the branch with `main` merged in.

- `pnpm check`: passed. 807 unit tests, lint, types, format and the build of every app.
- `pnpm test:e2e` (every app, built the same way as on GitHub, without test files): 808 passed, none failed or skipped. 156 of them are for the website and 70 for Corex Admin.
- `pnpm --filter @corex/db test:db`: 764 passed in 51 files.
- GitHub, commit `2448c00`: both jobs passed.

**Not tested**

- The three workbooks were not opened in Microsoft Excel itself, only in LibreOffice.
- Nothing was tried on a real phone. Phone sizes were tested in Chromium.
- The hub was not tried on Vercel or with the live database. Local Supabase was used.
- A real WhatsApp message and a real mobile money payment were not made.
- The skill `review-animations` can only be started by the owner, so the small movements were written with `emil-design-eng` but not reviewed with that skill.

## 4. How the workbooks' totals were checked

Each workbook was recalculated by LibreOffice without internet. A separate program in Python worked out the same figures from the raw lines, in exact decimals, without reading any formula. The two were compared cell by cell.

- **Tuition tracker:** the example, three random schools and an empty file, about 4,200 figures.
- **Susu tracker:** the example, 15 random groups with every rhythm, and an empty file.
- **Cashbook:** the example, three random books and an empty file, about 12,100 figures.

All agreed, with amounts up to 88 million. Every warning was made to appear once. All three pass Admin's upload check, also the stricter one from this audit. The print areas of long lists use a formula that LibreOffice ignores, so look at the print preview in Excel.

## 5. Files changed outside the hub, and why

**Website**

- `app/layout.tsx`, `components/site-chrome.tsx`: the hub has its own header and footer.
- `components/site-header.tsx`, `site-footer.tsx`: a link to the hub. "Home" leaves the menu where there is no room. The footer's contact column is shared.
- `app/page.tsx`, `app/globals.css`, `components/breadcrumb.tsx`: the homepage band and its cards, and a shorter trail on phones.
- `app/contact/page.tsx`, `content/contact.ts`: "When we answer".
- `app/pricing/page.tsx`, `content/pricing.ts`: one list of ways to pay, monthly prices as numbers, a link to the cost calculator. No price changed.
- `app/legal/[doc]/page.tsx`, `content/legal.ts`: files from the hub, the 7-day exception, buyers' details, new date.
- `app/sitemap.ts`, `app/robots.ts`, `app/llms.txt/route.ts`, `lib/structured-data.ts`: search engines.
- `app/contact/actions.ts`, `lib/client-ip.ts`: a helper moved to its own file so that downloads can use it.
- `components/analytics.tsx`: not on secret addresses. `lib/demo.ts`: finds a demo by its address. `lib/log-error.ts`: one line in the server log.
- `next.config.ts`, `lib/placeholders.ts`: stops an unfinished release, `/terms` leads to the Terms, and the guides' texts travel with the page.

**Corex Admin**

- `lib/shell.tsx`, `lib/activity.ts`: menu and activity log. `lib/daily-job.ts`: finding 4, and buyers' details removed after two years.

**Shared**

- `packages/core/src/xlsx-read.ts`: the part that opens a workbook can be used by the upload check, and refuses two parts with one name. Church uses it to bring in lists of members.
- `packages/core/package.json`, `packages/db/types/admin.ts`, `playwright.config.ts`: new modules, database types, test files for the hub.
- `e2e/web/site.spec.ts`: two tests adjusted because the homepage now refreshes every 2 minutes.
- `.claude/install-skills.sh`, `docs/skills.md`, `CLAUDE.md`: the shorter list of skills, and where the hub is.

## 6. What the owner must do

**Before the merge**

- Done on 24 December 2026: the working hours, the reply and delivery times (`apps/web/content/contact.ts`), and the names of the author and the reviewer (`apps/web/content/hub/guides.ts`).
- Read the three guides with somebody who knows susu and an accountant, above all the part about the Central Bank of Liberia.
- Read the new parts of the Terms and the Privacy policy. Put the day of the release in `legalUpdated` (`apps/web/content/legal.ts`).

**Right after the release**

- Claude runs **Website database**, which applies migration `0018_hub`. Until then the hub shows guides and calculators only, and Business Hub in Admin gives an error.
- Upload the three workbooks and their pictures in Admin, with these addresses: `tuition-tracker`, `susu-tracker`, `multi-currency-cashbook`. The texts are in `what-to-type-in-admin.md` in the zip from the chat.
- Open each workbook in Microsoft Excel, and look at the print preview, before publishing it.
- Make one test order with your own number, and open its link on a phone.
