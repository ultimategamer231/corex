# Corex Admin — Build Specification (addition to SPEC.md)

Version 1.0 · 29 October 2026

This file adds the Corex Admin app to the existing monorepo. `SPEC.md` (Version 1) still applies; where the two conflict, this file wins for `apps/admin` only. Business context is in `BUSINESS.md`.

---

## 0. Instructions for Claude Code

1. Version 1 is complete. Reuse its packages (`core`, `ui`, `pdf`, `db`, `config`), conventions, migration runner and tests. Do not duplicate what exists; extend it.
2. Before building, compare this spec with the code that actually exists (especially the website `leads` table, the core billing module and the core `audit_events` table) and report any mismatch with a recommended resolution.
3. Build in the order of Section 14. Do not start a block until the previous one passes its "Done when" checks.
4. Every rule marked **[must]** has an automated test, written in the same block.
5. Nothing in Section 15 (Not in this release) gets built.

---

## 1. What we are building

An internal back-office app for Corex staff at `admin.<domain>`:

| Area | Purpose |
| --- | --- |
| Leads | Work the quote and contact requests from the website (today they are only in Supabase and in Resend emails) |
| Clients | Organizations with a contract: contacts, contract, deployment details, documents |
| Subscriptions | Managed-plan renewals and Handover-plan warranties |
| Invoices and receipts | Create, discount, download as PDF, email, share by link, record payments, issue receipts |
| Dashboard | One screen showing what needs attention and how the business is doing |
| Activity log | A permanent record of everything done in the admin |
| Settings | Company details, invoicing, price list, renewal rules, team, security |

**One role only:** every admin can do everything. Accountability comes from the activity log, not from permissions.

**The admin never reads client system data** (student records, patients, finance data inside client apps). It stores business facts about clients only.

---

## 2. App, hosting and environment

- New app `apps/admin`, Next.js App Router, same stack as Version 1 (`SPEC.md` Section 2). Shares `packages/ui` theme tokens and shell patterns.
- Own Vercel project. Domain `admin.<domain>` (domain still to be decided; use `NEXT_PUBLIC_ADMIN_URL`).
- Search engines blocked: `robots.txt` disallow all, `X-Robots-Tag: noindex, nofollow` on every response.
- Data lives in the existing `corex_web` schema (where website leads already are). Apply the core migrations (settings, audit, billing) to `corex_web` through the existing migration runner as product `admin`.
- Supabase plan: `corex_web` currently sits on the Free tier, which has no automatic backups. The nightly schema backup from `SPEC.md` 4.5 **[must]** include `corex_web`.

New environment variables (add to `.env.example`, commented):

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_ADMIN_URL` | Base URL, used in emails and client view links |
| `RESEND_API_KEY` | Email sending (already used by the website) |
| `EMAIL_FROM` | Sender, e.g. `Corex Billing <billing@<domain>>` |
| `CLIENT_EMAIL_ENABLED` | `false` until the sending domain is verified in Resend (Section 9.6) |
| `CRON_SECRET` | Protects the scheduled job route |
| `TRUSTED_DEVICE_SECRET` | Signs the "trust this device" cookie |

---

## 3. Sign-in and team

### 3.1 Flow

1. **Invite:** an admin enters name and email in Settings → Team. The invited person receives an email with a one-time link (valid 72 hours) to set a password. No public sign-up exists.
2. **Password:** email + password through Supabase Auth. Minimum 12 characters.
3. **Email code:** after a correct password, a 6-digit code is emailed. The session is not usable until the code is verified.
4. **Trust this device (optional checkbox):** skips the email code on that device for 30 days.

### 3.2 Rules [must]

| ID | Rule |
| --- | --- |
| AUTH-01 | No admin route, server action, API route or database read works until the email code is verified. Enforce in middleware, in every server action, **and** in RLS (table `admin_sessions` keyed by the Supabase JWT `session_id` claim with `code_verified_at`), so a password-only session reads nothing |
| AUTH-02 | Codes: cryptographically random, stored hashed, expire after 10 minutes, single use, max 5 wrong attempts then the code is void |
| AUTH-03 | Code resend: at most 1 per minute and 5 per hour per admin |
| AUTH-04 | 5 failed passwords for an email (or 20 from one IP) in 15 minutes pauses sign-in for 15 minutes; the message never reveals whether the email exists. A sign-in the service could not check (down, slow or busy) says so and does not count (owner, 2026-12-24) |
| AUTH-05 | Sessions end after the inactivity timeout set in Settings (default 4 hours) |
| AUTH-06 | Trusted-device cookie: HttpOnly, Secure, SameSite=Lax, signed, bound to the admin; stored as a hash in `trusted_devices`; revoked when the admin is removed |
| AUTH-07 | Removing an admin signs them out everywhere at once. The last remaining admin cannot be removed |
| AUTH-08 | Sign-ins, failed sign-ins, code sends, invites, removals and password resets are written to the activity log |

In development, when `CLIENT_EMAIL_ENABLED=false` and Resend cannot deliver, print sign-in codes to the server console only. Never in production.

---

## 4. Data model (schema `corex_web`)

Money follows `SPEC.md` CORE-04/05: integer minor units plus currency; USD and LRD are never summed together. All tables use UUID keys, `created_at`, `updated_at`, `created_by`.

| Table | Key columns |
| --- | --- |
| `admins` | `user_id` (auth.users), `name`, `email`, `status` (`invited`/`active`/`removed`), `invited_by`, `last_active_at` |
| `admin_sessions` | `user_id`, `session_id` (Supabase JWT claim), `code_verified_at`, `ip`, `user_agent`, `last_seen_at` |
| `login_codes` | `user_id`, `code_hash`, `expires_at`, `attempts`, `used_at` |
| `trusted_devices` | `user_id`, `token_hash`, `expires_at`, `revoked_at` |
| `leads` | **existing table, extended:** `stage` (`new`/`contacted`/`demo_booked`/`quoted`/`won`/`lost`), `assigned_admin_id`, `follow_up_on`, `next_step`, `lost_reason`, `quote_amount_minor`, `quote_currency`, `quote_sent_at`, `converted_client_id`, `source` (`website`/`manual`) |
| `lead_activities` | `lead_id`, `type` (`note`/`call`/`whatsapp`/`meeting`/`demo`/`stage_change`/`form`/`quote`), `body`, `admin_id`. Append-only, like the activity log |
| `clients` | `name`, `country`, `city`, `address`, `source_lead_id`, `notes` |
| `client_contacts` | `client_id`, `name`, `title`, `email`, `phone`, `is_primary`, `is_billing` |
| `contracts` | `client_id`, `number` (`CT-YYYY-NNN`, sequential), `product` (`school_college`/`school_highschool`/`clinic`/`finance`/`loyalty`/`church`/`hotel`/`custom`), `plan` (`managed`/`handover`), `total_minor`, `currency`, `signed_on`, `milestone_scheme` (default `50/30/20`) |
| `deployments` | `client_id`, `contract_id`, `product_version`, `environment` (`setup`/`staging`/`live`/`paused`/`ended`), `app_url`, `supabase_project_ref`, `schema_name`, `hosting`, `target_go_live`, `went_live_on`, `warranty_ends_on`, `hosting_cost_minor_per_month`, `hosting_cost_currency` |
| `subscriptions` | `client_id`, `contract_id`, `purpose` (`managed`/`maintenance`), `period` (`year`/`month`), `renewal_amount_minor` (one period, without extras), `currency`, `months_per_invoice`, `extras`, `starts_on` (go-live), `next_renewal_on`, `billed_from` and `anchor_day` (monthly), `notice_on`, `stops_on`, `paused_at`, `ended_at` |
| `client_documents` | `client_id`, `name`, `storage_path`, `size_bytes`, `mime_type`; private bucket, signed URLs (10 minutes) |
| `price_list_items` | `name`, `kind` (`product`/`addon`), `managed_year1_minor`, `renewal_minor`, `handover_minor`, `monthly_minor`, `setup_minor`, `unit_label`, `active` |
| `invoices`, `invoice_lines`, `payments`, `receipts` | **reuse the Version 1 core billing tables.** Add to `invoices`: `party_type = 'client'`, `contract_id`, `kind` (`milestone`/`renewal`/`custom`), `milestone_no`, `discount_type` (`percent`/`fixed`/null), `discount_value`, `discount_minor`, `discount_reason` (internal), `tax_rate_bp`, `tax_minor`, `note`, `sent_at`, `emailed_to`, `public_token_hash`, `public_expires_at` |
| `email_log` | `to`, `cc`, `subject`, `template`, `entity_type`, `entity_id`, `resend_id`, `status` (`queued`/`sent`/`failed`/`skipped_disabled`), `error` |
| `hub_tools`, `hub_files`, `hub_pictures`, `hub_orders`, `hub_links`, `hub_previews`, `hub_downloads`, `hub_retired_addresses` | Business Hub (Section 8.3); private bucket `{schema}_hub` |
| `tools_people`, `tools_phones`, `tools_codes` | Free accounts of Corex Tools (Section 8.4), signed-in phones, and codes that are only hashed |
| `settings` | **reuse core table.** `config` holds: company details, tax ID, invoice and receipt prefixes, default terms (days), default currency, tax on/off and rate, payment methods (shown/hidden + text), renewal rules on/off, minimum renewal-to-hosting multiplier (default 3), session timeout |

Every table has RLS enabled, readable and writable only by an `active` admin with a verified session (AUTH-01). The anon role reads nothing except through the client view link route (Section 9.5).

---

## 5. Activity log

### 5.1 Contents

One append-only table. If the Version 1 core `audit_events` table can carry these columns, extend it instead of creating a second table, and report the choice.

Columns: `id`, `at`, `actor_type` (`admin`/`system`/`website`/`client_link`), `actor_admin_id`, `area` (`sign_in`/`leads`/`clients`/`invoices`/`payments`/`subscriptions`/`settings`/`team`/`system`), `action`, `entity_type`, `entity_id`, `summary`, `changes` (jsonb before → after), `ip`, `user_agent`, `prev_hash`, `row_hash`.

Written by:
- **Database triggers** on every admin-owned table for insert, update and delete, so no change can bypass the log.
- **Server code** for events that are not row changes: sign-in success and failure, code sent, invite sent, email sent or failed, PDF downloaded, CSV exported, client view link opened, scheduled job runs.

### 5.2 Rules [must]

| ID | Rule |
| --- | --- |
| LOG-01 | No role, including `service_role`, can update, delete or truncate log rows: privileges revoked **and** a `BEFORE UPDATE OR DELETE` trigger that raises an error. A test proves an update and a delete both fail |
| LOG-02 | Each row stores `row_hash = sha256(prev_hash + row content)`. `pnpm admin:verify-log` recomputes the chain and reports the first broken row |
| LOG-03 | Corrections are new entries, never edits. Voiding an invoice or payment writes its own entry with the reason |
| LOG-04 | The log page lists entries newest first, filters by admin, area and date range, searches summaries, expands to show `changes`, and exports the filtered set to CSV |
| LOG-05 | Secrets are never logged: no passwords, codes, tokens or full card/account numbers |

---

## 6. Screens and routes

The mockup (`corex-admin-mockup.zip`) is the visual reference. Rebuild it with the Version 1 UI kit and tokens. Text in square brackets is placeholder content.

| Route | Mockup file | Contents |
| --- | --- | --- |
| `/login` | `Login.dc.html` (step 1) | Email, password, forgot password |
| `/login/code` | `Login.dc.html` (step 2) | 6-digit email code, trust device, send new code |
| `/forgot-password`, `/reset-password`, `/invite/[token]` | — | Standard flows, same layout |
| `/` | `Main.dc.html`, `DashboardMobile.dc.html` | Dashboard (Section 7) |
| `/leads` | `Leads.dc.html`, `LeadsMobile.dc.html` | Table, board and mobile card views; stage tabs with counts; search; filters; CSV export; add lead |
| `/leads/[id]` | `LeadDetail.dc.html` | Original request, stage stepper, notes and activity, assignment, follow-up, quote, convert to client |
| `/clients` | `Clients.dc.html` | List with status filters and totals |
| `/clients/[id]` | `ClientDetail.dc.html` | Tabs: Overview (milestones, deployment, subscription, hosting-cost check), Invoices, Contacts, Documents, Activity |
| `/subscriptions` | `Subscriptions.dc.html` | Renewals with reminder status, Handover warranties, renewal rules summary |
| `/invoices` | `Invoices.dc.html` | Invoices and Receipts tabs; status chips; totals per currency |
| `/invoices/new` | `InvoiceNew.dc.html` | Client, terms, currency, milestone picker, line items, price list, discount, note, live preview |
| `/invoices/[id]` | `InvoiceDetail.dc.html`, `InvoiceDetailMobile.dc.html` | Document preview, download, email, WhatsApp text, client view link, record payment, receipts, history, void |
| `/hub`, `/hub/orders`, `/hub/[id]` | — | Business Hub: tools, orders, one tool (Section 8.3) |
| `/tools` | — | Corex Tools: people with a free account (Section 8.4) |
| `/activity` | `ActivityLog.dc.html` | Section 5 |
| `/settings/[section]` | `Settings.dc.html` | Company, Invoicing and payments, Price list, Renewals, Team, Security |
| `/i/[token]` | `InvoiceDoc.dc.html` | Public client view of one invoice (Section 9.5) |
| `/api/cron/daily` | — | Scheduled job (Section 10), protected by `CRON_SECRET` |

Shared: `Sidebar.dc.html` and `Topbar.dc.html` (global search, notifications, New menu, mobile drawer). The "Sample data" chip in the mockup appears only when sample data is loaded (Section 13).

---

## 7. Dashboard

| Block | Definition |
| --- | --- |
| New leads, last 7 days | Leads created in the last 7 days; sub-line: how many are still `new` |
| Open pipeline | Leads in `new`, `contacted`, `demo_booked`, `quoted`; sub-line: count and sum of quotes sent (per currency) |
| Outstanding | Sum of balances of `sent`, `partially_paid` and overdue invoices, **per currency**; sub-line: overdue count |
| Collected this year | Sum of posted payments this calendar year, per currency |
| Needs attention | Overdue invoices; follow-ups due today or tomorrow; uncontacted new leads; renewals due within 30 days; warranties ending within 45 days; systems that close within 7 days, that can only be looked at, that are closed, or that are not connected (9.8); clients who are stopping. Each links to its record |
| Lead pipeline | Count per stage; win rate = won ÷ (won + lost) this year |
| Collected by month | USD by month for the current year as a bar chart; LRD shown separately, never added |
| Renewals | Next renewals, and clients who can only look or are closed |
| Recent activity | Last 6 activity log entries |

All figures come from the database through tested query functions, not computed in components.

---

## 8. Leads and clients

### 8.1 Leads [must]

| ID | Rule |
| --- | --- |
| LEAD-01 | Website submissions appear as stage `new`, source `website`, with every original form field read-only |
| LEAD-02 | Manual leads (source `manual`) need name, organization and phone or email |
| LEAD-03 | A likely duplicate (same phone or email as an existing lead or client contact) shows a warning with a link |
| LEAD-04 | Moving to `lost` requires a reason. Every stage change writes a `stage_change` activity |
| LEAD-05 | Notes and activities are append-only |
| LEAD-06 | A lead can be converted once. Conversion runs in one database transaction and creates: client, primary contact, contract, deployment (`setup`), subscription (Managed plan only), and optionally the milestone draft invoices; then sets stage `won` and `converted_client_id` |
| LEAD-07 | Leads export to CSV with the current filters |

### 8.2 Clients

- Status shown in lists is derived, not stored: `setting up` (deployment not live), `active`, `renewal due` (within 30 days), `viewing only` and `closed` (not paid, 9.8), `support stopped` (maintenance not paid), `stopping` (notice given), `paused`, `ended`, `in warranty` (Handover, before `warranty_ends_on`). A monthly client is `renewal due` only while an invoice is waiting.
- Hosting-cost check: show a warning when what the client pays in a year is below (monthly hosting cost × 12 × the multiplier from Settings). Compare only when both use the same currency; otherwise show "cannot compare".
- Documents: PDF, JPG, PNG up to 10 MB in a private bucket; download through signed URLs.

### 8.3 Business Hub (owner's decision, 24 December 2026)

The owner publishes, edits and deletes the Business Hub's templates and handbooks here, free and paid. There is no private repository. Calculators and guides are part of the website's code. Plan: `docs/business-hub-plan.md`. Database: `packages/db/admin/migrations/0018_hub.sql`.

| ID | Rule |
| --- | --- |
| HUBA-01 | A tool is a `draft`, `published` or `hidden`. Publishing needs a file, a title, one line, a description and one picture, and says what is missing |
| HUBA-02 | The website shows a change within 5 minutes without a deployment, keeps the last good page when the database does not answer, and builds without a database |
| HUBA-03 | The address cannot change after the first publishing. The address of a deleted tool that was public is never used again |
| HUBA-04 | A published tool is hidden before it can be deleted. A sold tool cannot be deleted |
| HUBA-05 | Files: `.xlsx` or PDF, at most 20 MB. The server opens each one and refuses macros, links to other files, data connections and anything that only has the right name. Every version is kept; one is current |
| HUBA-06 | Pictures: up to four PNG or JPG, each with a description for screen readers |
| HUBA-07 | A paid file has no public address. A guess, an old, used, expired or refunded link, a draft and a hidden tool give nothing |
| HUBA-08 | A free file downloads through `/hub/download/<address>`: counted per tool and day without personal data, then a link that ends after 10 minutes |
| HUBA-09 | An order is made after the money arrived. A payment reference works once. The order gets a personal link: 7 days, 5 downloads, only its hash is stored |
| HUBA-10 | Opening a personal link uses nothing up; only its Download button does. A new link stops the old one and gives the newest version |
| HUBA-11 | After a new version, the tool's page lists the buyers who have an older one |
| HUBA-12 | A refund needs a reason and stops the link for good. Admin only records it |
| HUBA-13 | Orders are not part of invoices, receipts or the Money report. Their total is on the Orders screen |
| HUBA-14 | Buyers' names and numbers are removed 2 years after the order by the daily job, and are not written to the activity log |
| HUBA-15 | Only a signed-in admin reads or writes these tables. The website's server has functions, not tables. Visitors have nothing |

### 8.4 Corex Tools (owner's decision, 25 December 2026)

People who made a free account at tools.corexlr.com. The screen lists them, exports them for a newsletter and deletes an account for somebody who asks. Plan and rules ACC-01 to ACC-09: `docs/tools-plan.md`. Database: `packages/db/admin/migrations/0019_tools.sql`.

| Part | Contents |
| --- | --- |
| Numbers | Accounts, people who want news, new in the last 7 days, the tool most people used first |
| List | Name, email, signed up, answer about news with its date, first tool. Tabs All, Said yes, Said no; search by name or email; filter by first tool |
| Export CSV | Everybody of the current filter. Only people who said yes have a personal link that stops the news with one tap (ACC-08) |
| Delete | For somebody who asked. At once, with a confirmation |
| Activity log | Deletions and exports, without names or email addresses (ACC-09). Sign-ups are not logged |

---

## 9. Invoices, payments and receipts

### 9.1 Creating

- Kinds: `milestone` (from a contract), `renewal`, `custom`.
- Milestones: the contract total split by the scheme (default 50/30/20). Amounts are computed in minor units; the last milestone takes any rounding remainder so the milestones always add up to the total.
- Lines: description, quantity, unit price; or prefilled from the price list. Price list changes never alter existing invoices.
- Currency per invoice: USD or LRD. One currency per invoice.

### 9.2 Totals [must]

| ID | Rule |
| --- | --- |
| INV-01 | subtotal = sum of lines |
| INV-02 | Discount is optional: percent (0–100) or fixed amount; percent rounds half up to the nearest minor unit; discount can never exceed the subtotal; the internal reason never prints |
| INV-03 | Tax applies only when turned on in Settings: one rate, applied after the discount, rounded half up. Off by default |
| INV-04 | total = subtotal − discount + tax. The discount and tax lines print only when they are not zero |
| INV-05 | Numbers (`CX-YYYY-NNNN`, `RC-YYYY-NNNN`) are assigned when an invoice is sent or a receipt is issued, sequential per prefix, never reused. Drafts have no number |
| INV-06 | Sent invoices cannot be edited; they are voided with a reason and replaced. Voided invoices stay visible, struck through |

### 9.3 Payments [must]

| ID | Rule |
| --- | --- |
| PAY-01 | Record amount, date, method (`orange_money`/`mtn_momo`/`bank_transfer`/`wire`/`cash`/`usdt`), reference. Currency must match the invoice |
| PAY-02 | Part payments allowed; a payment larger than the balance is rejected |
| PAY-03 | Each posted payment creates a receipt automatically, in the same transaction |
| PAY-04 | Status updates automatically: `sent` → `partially_paid` → `paid`; overdue is derived from the due date |
| PAY-05 | Payments are voided with a reason, never deleted; voiding recalculates the balance and status and voids its receipt |
| PAY-06 | Paying a yearly renewal invoice moves the subscription's `next_renewal_on` forward one year |

### 9.4 Documents (PDF)

- New templates in `packages/pdf` matching `InvoiceDoc.dc.html`: invoice, receipt, and quote (same layout, title "QUOTE"). A4.
- Layout: logo and company name top left; large "INVOICE" / "RECEIPT" title, date and number top right; office address and "To:" block; teal table header row; lines with bold titles and small descriptions; totals right-aligned with a solid "TOTAL DUE" block (green "AMOUNT PAID" block on receipts); note on the left; "Thank you for your business"; footer in three columns: Questions, Payment info (from Settings), Terms and notes; generated date and time and page number (`SPEC.md` CORE-10).
- Drafts carry a "DRAFT" watermark and "Number assigned on sending".
- The on-screen preview and the PDF use the same data and must match.

### 9.5 Client view link [must]

| ID | Rule |
| --- | --- |
| LINK-01 | Each sent invoice gets a link `/i/<token>`: 32 random bytes, stored hashed, valid 30 days, can be regenerated (which revokes the old one) |
| LINK-02 | The page shows only that invoice, its status and balance, the payment instructions, and a PDF download. No other client or Corex data |
| LINK-03 | Expired, revoked or voided links show a plain "This link is no longer valid. Contact Corex." page |
| LINK-04 | Rate limited, `noindex`, and each first open per day is written to the activity log |

### 9.6 Email

- Templates (React Email or plain HTML through Resend): sign-in code, invite, invoice (PDF attached + client view link), receipt (PDF attached), renewal reminders.
- **The sending domain is not verified in Resend yet.** While `CLIENT_EMAIL_ENABLED=false`, the Email buttons show as disabled with the hint "Verify the sending domain in Settings to email clients", and Download plus Copy for WhatsApp still work. Every attempt is recorded in `email_log`.
- **Sign-in codes also need a verified domain to reach other admins.** Domain verification is a launch blocker for the admin in production.
- WhatsApp: "Copy for WhatsApp" copies a prepared message with amount, due date and client view link; for a late invoice the message is a reminder. No WhatsApp API in this release.

### 9.7 Monthly billing and maintenance [must] (owner's approval, 25 December 2026)

Plan: `docs/monthly-billing-plan.md`. Migration `packages/db/admin/migrations/0019_monthly_billing.sql`. Tests: `packages/db/test/admin-monthly.db.test.ts` and `e2e/admin/monthly.spec.ts`.

| ID | Rule |
| --- | --- |
| BIL-01 | A Managed client pays by the year or by the month. By the month, the contract is the setup: one payment, before the work begins |
| BIL-02 | The first month starts on the day of going live, and is due 7 days after its invoice is sent. A day entered long afterwards starts with the month that is running |
| BIL-03 | The invoice for a month is made 7 days before the last day already paid, once, and is due on that last day. The client always has at least 7 days after it is sent |
| BIL-04 | Months are counted from the first day, never from the previous date. A client who starts on the 31st pays on the last day of shorter months |
| BIL-05 | No new invoice is made by itself while one is unpaid; an admin can still make one |
| BIL-06 | One reminder, 1 day before the last day |
| BIL-07 | Replaced by 9.8 |
| BIL-08 | A voided payment reopens only its invoice. A voided invoice or a deleted draft opens its month again |
| BIL-09 | Notice is 30 days. A monthly client then pays to the end of the month that has started, a yearly one keeps the year they paid for. No invoice goes past the last day |
| BIL-10 | Maintenance is for Handover clients who ask for it, by the year or by the month, and starts the day after the free warranty |
| BIL-11 | Yearly clients: dates and invoices as before (PAY-06), reminders as in 9.8 |
| BIL-12 | Changing between yearly and monthly waits until no renewal invoice is open |

- Extras (for example an extra branch) are lines on the same invoice. One invoice covers 1, 3, 6 or 12 months.
- A paused system gets no invoices, and the time it was paused is not billed by the month.
- New prices are used from the next invoice; invoices already made do not change.

### 9.8 The end of a subscription [must] (owner's decision, 25 December 2026)

Plan: `docs/no-grace-plan.md`. Migration `packages/db/admin/migrations/0020_no_grace.sql`, the switch in `packages/product/src/subscription.ts`, the answer in `apps/admin/app/api/system/[id]/route.ts`. Tests: `packages/db/test/admin-monthly.db.test.ts`, `packages/product/src/subscription.test.ts`, `e2e/clinic-ended`, `e2e/admin/monthly.spec.ts`.

| ID | Rule |
| --- | --- |
| END-01 | After the last paid day a system can be opened, printed and exported for 30 days. Nothing new can be added or changed, by anyone, also not by patients, guests or members on public pages, or by records that waited on a phone |
| END-02 | After those 30 days every page shows one screen: how to pay, and that nothing is deleted |
| END-03 | By the year: the invoice 30 days before the last day, reminders 7 days and 1 day before. By the month: every receipt says until when is paid, the invoice comes 7 days before, one reminder 1 day before |
| END-04 | The dashboard and the phones say it the day before and on the last day, so the owner can check whether the money came in |
| END-05 | An invoice for the next period is due on the last day already paid, and never sooner than 7 days after it is sent. An invoice that was never sent closes nothing |
| END-06 | A payment recorded in Admin opens the system within minutes. If it was viewing only or closed, the new year or month starts on the day of payment |
| END-07 | "Give more days": only the owner (the first active admin), with a reason, at most 30 days from today, in the activity log, and it can be taken back |
| END-08 | Clients who signed before this rule keep their old 30 days until their next renewal is paid |
| END-09 | A client's system asks Admin for its dates with its own random number (`COREX_SYSTEM_ID`) and gets only dates and yes-or-no facts. It keeps an answer 30 minutes, 1 minute when it is not open. Without an answer it keeps the last one; it never closes because Admin cannot be reached |
| END-10 | A live Managed system that never asked is on the dashboard as not connected |
| END-11 | Handover systems, demos, the website and Admin never close. For maintenance only support stops |
| END-12 | Paused and Ended in Admin close a connected system at once |

---

## 10. Scheduled job (daily, 07:00 Africa/Monrovia)

Use the scheduler Version 1 already uses (GitHub Actions or Vercel Cron) to call `/api/cron/daily` with `CRON_SECRET`.

| Step | Rule |
| --- | --- |
| Renewal invoice | 30 days before the last day (7 days for a monthly client, 9.7), create the renewal invoice if none exists for that period, send it (email if enabled) |
| Reminders | 7 days and 1 day before the last day, if unpaid; for a monthly invoice only 1 day before |
| Closing | Nothing to do: each system closes by itself from its dates (9.8). The run counts who closes tonight, who can only look and who is closed |
| Warranties | Flag Handover warranties ending within 45 days |
| Business Hub | Remove the name and number of buyers 2 years after their order (HUBA-14) |
| Corex Tools | Email 10 accounts a day at most that nobody used for 2 years, and delete them 30 days later. Without a sent email nothing is deleted. Remove old codes and ended sign-ins |

**[must]** The job is idempotent (running it twice in a day changes nothing the second time), each rule can be switched off in Settings, and every run is logged. A client whose invoice cannot be made is named in the log and does not stop the others.

---

## 11. Search, notifications and exports

- Global search (`Ctrl K` / `Cmd K` and the top bar field): leads by name, organization, phone or email; clients by name; invoices and receipts by number. Results grouped by type, keyboard navigable.
- Notifications bell: the "Needs attention" items, with an unread count.
- CSV exports: leads, invoices, receipts, Corex Tools accounts and the activity log, all respecting current filters, all written to the activity log.

---

## 12. Quality

All Version 1 quality standards apply (WCAG 2.2 AA, OWASP Top 10, security headers, Core Web Vitals, TypeScript strict, tests per `[must]` rule). In addition:

- Every write goes through a server action that validates with zod, checks the verified session, and runs inside a transaction where more than one table changes.
- Money and totals are computed in one tested module shared by the screen, the PDF and the database checks.
- Mobile: dashboard, leads, lead detail and invoice detail must be fully usable at 390 px.

---

## 13. Sample data

`pnpm admin:seed` loads the mockup's placeholder data (the leads, clients, contracts and invoices shown in the mockup) and marks every row `is_sample = true`. It refuses to run unless `ADMIN_ALLOW_SEED=true`, and never runs in production. `pnpm admin:unseed` removes only `is_sample` rows. The "Sample data" chip shows while any sample rows exist.

---

## 14. Build order

| Block | Build | Done when |
| --- | --- | --- |
| A1 | `apps/admin` scaffold, Vercel config, noindex, admin tables, sessions, invite, password + email code, lockout, timeout, trusted devices, activity log with hash chain and immutability | AUTH-01 to 08 and LOG-01 to 05 tests pass; sign-in works end to end in development |
| A2 | Leads list (table, board, cards), lead detail, notes, assignment, follow-ups, quotes, CSV export | LEAD-01 to 05 and 07 pass |
| A3 | Clients, contacts, contracts, deployments, subscriptions, documents, lead-to-client conversion | LEAD-06 passes; derived statuses tested |
| A4 | Invoices, discounts, tax setting, PDFs, numbering, payments, receipts, voids, client view link, email (behind the flag), WhatsApp text | INV, PAY and LINK rules pass; PDF matches preview |
| A5 | Dashboard, subscriptions page, daily job, search, notifications, settings, sample data seed | Dashboard figures match fixtures; job idempotency test passes |
| A6 | Hardening: security headers, rate limits, accessibility, E2E tests, backups include `corex_web`, README and runbook | Section 12 checks pass; E2E: website lead → convert → milestone invoice with discount → PDF → part payment → receipt → renewal job → log verified |

---

## 15. Not in this release

Multiple roles or permissions, authenticator apps, client portal accounts, online card or mobile money payments, WhatsApp API sending, support tickets, expense tracking, multi-branch billing, currency conversion between USD and LRD, automatic pausing of client systems.
