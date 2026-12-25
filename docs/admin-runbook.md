# Corex Admin: running it

Plain steps for the owner.

Setting it up (the domain, email, Vercel, Supabase, GitHub, your first admin account and backups) is in **`docs/go-live.md`**, with every value filled in for `corexlr.com`. The full step-by-step user guide for the team is **`docs/admin-guide.md`**. This page is the short owner checklist.

## Day to day

- **Every morning**: the dashboard's **Needs attention** list and the bell show overdue invoices, follow-ups, new leads, renewals and ending warranties.
- **Renewals**: 30 days before a renewal, the daily check sends the renewal invoice by email from `billing@corexlr.com` (with `CLIENT_EMAIL_ENABLED=true`). You can also share it with **Copy for WhatsApp**. For a client who pays by the month it is 7 days before each month.
- **Invoices**: after **Send invoice**, use **Email** (PDF attached, with a client view link) or **Copy for WhatsApp**.
- **A client who has not paid**: after the last paid day their system can only be looked at and exported for 30 days, then it is closed. The dashboard warns you the day before. Record the payment and it opens within minutes. Money on its way: **Give more days** on the client's page.
- **Lost phone**: another admin resets your authenticator in **Settings** → **Team**. If you are the only admin: `pnpm admin:reset-authenticator` (`apps/admin/README.md`).
- **Checking the activity log**: `pnpm admin:verify-log --project web` reports whether any entry was changed.

## If something goes wrong

| What you see                             | What to do                                                                                                                         |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in says it is paused for 15 minutes | Too many wrong passwords. Wait 15 minutes.                                                                                         |
| The daily check run is red               | Open the run: a 401 means `ADMIN_CRON_SECRET` differs from Vercel's `CRON_SECRET`; a 503 means `CRON_SECRET` is not set in Vercel. |
| A client says their link no longer works | Links last 30 days, and a new one replaces the old. Open the invoice → **New client view link**.                                   |
| The admin shows a "Sample data" chip     | Example data was loaded. Remove it: `pnpm admin:unseed --project web`.                                                             |
