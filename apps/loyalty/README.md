# Corex Loyalty (`apps/loyalty`)

Next.js app for the Corex Loyalty system: a digital stamp card for restaurants, bars, cafes, salons, shops and other businesses. Guests join by scanning a QR code on the table and need no app, account or password. Staff scan the guest's code with their phone's camera, add the stamp and give the reward. Roles: Owner, Manager, Waiter (the word follows the kind of business). Plan and rules: `docs/loyalty-plan.md`.

## Run

```bash
pnpm db:local:start
pnpm db:fixture --schema dev_loyalty --product loyalty   # sample restaurant, one sign-in per role
node scripts/school-env.mjs --app loyalty --schema dev_loyalty
pnpm --filter @corex/loyalty dev                         # http://localhost:3010
```

Sign in as `owner@dev-loyalty.corex.test`, `manager@…` or `waiter@…` with `Test@2026pass`. A guest starts at `/t/table01`.

## How it fits together

- `app/(guest)`: the guest's pages (`/t/<table>`, `/r/<friend's code>`, `/me`, `/link/<token>`, `/stop/<token>`). No sign-in. A random secret in an httpOnly cookie opens the card; the database stores only its hash. All reads go through `lib/guest.ts` and functions only the server may call.
- `app/(app)`: the staff's pages, signed in, with the shared shell and offline saving. Rules (one stamp a day, rewards used once, cancelling) are database functions in `packages/db/loyalty/migrations`.
- `components/scanner.tsx`: the camera. `jsqr` reads the code in the browser because iPhones have no built-in reader for websites. The picture never leaves the device.
- The guest's QR code holds `https://<app>/stamp?code=MK-7K24`, so a phone's own camera app also opens the right page.
- Camera use needs `https` (or `localhost`) and is allowed only on staff pages (`next.config.ts`).

## Test

```bash
pnpm --filter @corex/loyalty lint
pnpm --filter @corex/loyalty typecheck
pnpm --filter @corex/loyalty test
pnpm --filter @corex/loyalty build
pnpm test:e2e --project=loyalty                          # from the repo root, after a build
```

`e2e/loyalty/scan.spec.ts` films the guest's real screen and feeds it to the waiter's camera, so the whole path from QR code to stamp is tested.

## Deploy (Vercel)

Each client and each demo is its own Vercel project created from this monorepo:

- Root Directory: `apps/loyalty`
- Framework preset: Next.js (install and build commands are detected; pnpm runs from the repo root)
- Environment variables: see `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` is required.
- `vercel.json` skips builds when nothing in this app or its packages changed (`turbo-ignore`).

## The public demo

`DEMO_MODE=true` on the `demo_loyalty` schema: Corex Restaurant and Bar, with a guest for every visitor and presenter mode at `/presenter`. See [docs/demos.md](../../docs/demos.md).

## Menu assistant, optional AI

Guests ask about the menu at `/me/menu`. The built-in assistant (`lib/assistant/scripted.ts`) answers from the menu and needs nothing. For a client with live AI, set these on the client's Vercel project and redeploy:

- `ANTHROPIC_API_KEY`: a key of its own per client, with a spending limit set in the Anthropic console. Without it, and always when `DEMO_MODE=true`, the built-in assistant answers.
- `ASSISTANT_MONTHLY_LIMIT`: questions a month that may use the key (1,000 when empty). After that the built-in assistant takes over until next month. The menu page shows the owner how many were used.
- `ASSISTANT_MODEL`: another model, normally not set.

Only the menu, the question and the earlier questions about the menu are sent, never the guest's name, number or card. Every AI answer is checked against the menu before a guest sees it (`grounded` in `lib/assistant/live.ts`); a wrong name, price or diet means the built-in answer is shown. Allergies are always answered from the menu's own lists. Questions are not stored.

## Text messages (SMS), optional

Without SMS, managers send messages from their own WhatsApp. To connect a client's SMS account, set these on the client's Vercel project and redeploy. Never put them in the app, the database or the repository.

- `APP_URL`: the client's address, with https. It is in the link that stops messages.
- `CRON_SECRET`: at least 16 random characters. Vercel sends it with the daily call to `/api/texts` (10:05 UTC).
- Twilio: `SMS_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `SMS_FROM` (a number, a sender name, or a messaging service that starts with MG).
- Another provider with a JSON address: `SMS_PROVIDER=http`, `SMS_URL`, `SMS_AUTHORIZATION` (the whole header, for example `Bearer ...`), `SMS_FROM`, and `SMS_BODY`, the request with `{to}`, `{text}` and `{from}` in it. The provider must answer with an error status when it refuses a text.

Then the owner switches on "Send texts by themselves every morning" in Settings, Messages. At most 200 texts go out a day, a guest gets one a week, and a number that fails three times in a month is left alone. The public demo never sends anything.
