# Corex Hotel (`apps/hotel`)

Next.js app for Hotel & Guesthouse Management: rooms, bookings, stays, bills, housekeeping, the restaurant, companies, halls and messages, for one hotel. Roles: Owner, Manager, Front desk, Housekeeper, Restaurant. Guests book on their phone without an account. Plan and rules (HOT-01 to HOT-22): `docs/hotel-plan.md`.

## Run

```bash
pnpm db:local:start
pnpm db:fixture --schema dev_hotel --product hotel       # sample hotel, one sign-in per role
node scripts/school-env.mjs --app hotel --schema dev_hotel
pnpm --filter @corex/hotel dev                           # http://localhost:3015
```

Sign in as `admin@dev-hotel.corex.test`, `manager@…`, `front-desk@…`, `housekeeper@…` or `restaurant@…` with `Test@2026pass`.

## How it fits together

- The rules are database functions in `packages/db/hotel/migrations`; the app never writes to a table directly, except the settings row and users.
- Time: every rule about time asks `clock()`, so tests can move it. The hotel's day (`today()`, `day_of()`) runs from 06:00 to 06:00.
- `lib/roles.ts`: who may open what. The database checks the same again.
- `lib/features.ts` has the words of the optional parts, `lib/feature-state.ts` whether they are on. `requireFeature()` closes a page while its feature is off. Corex sells them with `pnpm hotel:features --schema <name> --add <list>|all`.
- `components/table.tsx`: the one look of every table. `components/bits.tsx`: small parts used on many pages.
- `lib/offline-pages.ts`: the only pages that may stay on a device.
- `lib/offline`, `components/offline`: the front desk without internet (`docs/offline.md`, Hotel).
- `app/(book)`, `lib/online.ts`: the booking page for guests, without a sign-in. The server calls only the `online_*` functions with the service key; the phone keeps a secret in a cookie, the database its hash.

## Deploy (Vercel)

Each client and each demo is its own Vercel project created from this monorepo:

- Root Directory: `apps/hotel`
- Framework preset: Next.js (install and build commands are detected; pnpm runs from the repo root)
- Environment variables: see `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` is required.
