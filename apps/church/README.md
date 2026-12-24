# Corex Church (`apps/church`)

Next.js app for the Corex Church system: members, attendance, giving, pledges, expenses, events, messages and certificates, for one church or a church with branches. Roles: Pastor, Branch pastor, Secretary, Treasurer, Usher, Department head. Members open their own page on their phone without an account. Plan and rules: `docs/church-plan.md`.

## Run

```bash
pnpm db:local:start
pnpm db:fixture --schema dev_church --product church     # sample church, one sign-in per role
node scripts/school-env.mjs --app church --schema dev_church
pnpm --filter @corex/church dev                          # http://localhost:3012
```

Sign in as `admin@dev-church.corex.test`, `secretary@…`, `treasurer@…`, `usher@…`, `dept-head@…` or `pastor@…` with `Test@2026pass`.

## How it fits together

- The rules are database functions in `packages/db/church/migrations`; the app never writes to a table directly, except the settings row and users.
- `lib/branches.ts`: the branches a person works in. With one branch the app never mentions branches.
- `lib/roles.ts`: who may open what. The database checks the same again.
- Giving: `lib/giving-access.ts` decides what a person sees (totals, names, or only their own count); pages read `gift_list` and `correction_list`, never the tables, which nobody may read.
- Pledges and expenses: `lib/spending.ts` has the words and months, `lib/receipts.ts` the photos (private bucket, opened only through `/expenses/receipts/...`), `lib/waiting.ts` the numbers in the menu and on the dashboards.
- Soul-winning: `lib/souls.ts` (stages and words), `lib/souls-data.ts` (reading). Events: `lib/events.ts`; the services of every week are worked out, not stored.
- Messages: `lib/messages.ts` has the standard words and the [words in brackets], `lib/messages-data.ts` the lists and the text messages. The database decides who is on a list. SMS is optional (`SMS_*` in `.env.example`); without it only WhatsApp is offered.
- Bible: `public/kjv` (one file for each book, checked by a checksum in `lib/bible.test.ts`), `lib/bible.ts` (names, passages, search), `lib/bible-text.ts` (fetching and keeping it on the device, in a cache that signing out leaves alone).
- Certificates: `lib/certificates.ts` has the words; the PDF is in `packages/pdf`. `/certificate/[code]` is public: whoever holds the paper can check it.
- Reports: `lib/reports.ts` builds one table for the screen, the PDF and Excel. `lib/statements.ts` and `/reports/statements/pdf` make giving statements.
- The member's page: `app/(member)`, with `lib/my.ts` for everything a phone may ask (service role, by the hash of the phone's secret, never by a number or name). `app/(app)/members/page-actions.ts` makes the links and opens giving. `public/my-sw.js` is its own small service worker: it keeps the card and the Bible, nothing else.

## More branches

A church can open as many branches as it ordered. After an order, Corex raises the limit on the client's schema:

```sql
update client_example.plan set max_branches = 3;
```

The head pastor then opens the branch under Settings and gives its people access. The word "branch" appears only from then on. A chosen branch is kept in the `corex_branch` cookie; `getBranches()` reads it and ignores one that is not the person's own. Moving a member is in `lib/moves.ts` and migration 0011.

To try a church with three branches: `node packages/db/src/cli/fixture.ts --schema dev_church --product church-branches`.

## Deploy (Vercel)

Each client and each demo is its own Vercel project created from this monorepo:

- Root Directory: `apps/church`
- Framework preset: Next.js (install and build commands are detected; pnpm runs from the repo root)
- Environment variables: see `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` is required.
