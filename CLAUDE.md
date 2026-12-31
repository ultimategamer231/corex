# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Read first

- `docs/owner-todo.md`: what only the owner can do, in order. Update it at the end of every block (add, reorder, mark done what the owner confirmed or you checked) and point to it in the report.
- `docs/decisions.md`: decisions made for the owner, for review in the last phase. The owner reads this file and `owner-todo.md` in the app: short sections, one line per paragraph (no hard wraps), no wide tables. Major decisions keep their numbers (migrations refer to them); a new one gets Decision, Why and To change it.
- `PROGRESS.md`: current phase and block, owner answers, decisions made on the owner's behalf (D1, D2, ...), open questions. Read it at the start of every session and add a one-line entry per block.
- `docs/SPEC.md`: the build specification and source of truth. Build in the order of its Section 12; never build anything from Section 13 (Not in MVP). Every `[must]` rule (CORE-xx, SCH-xx, CLN-xx, FIN-xx, OFF-xx) needs a passing test.
- `docs/SPEC-ADMIN.md` and `docs/mockup-admin/*.dc.html`: specification and visual reference for `apps/admin`.
- `docs/mockup/*.dc.html`: visual reference for `apps/web` (design-tool files, they do not run). Placeholder text in `[brackets]` belongs in content files, never in components.
- Precedence when sources conflict: owner instructions and the master prompt's amendments, then SPEC.md, then the mockup (visual only). Ask before changing money, grading, payroll, fee or clinical logic, schema beyond SPEC, auth/security approach, or adding risky dependencies.

## Commands

```bash
pnpm install
pnpm check                         # everything CI runs: format, root lint/typecheck, lint, typecheck, test, build
pnpm lint | typecheck | test | build   # turbo across all workspaces
pnpm --filter @corex/ui test       # one workspace
pnpm --filter @corex/ui exec vitest run src/shell/nav-utils.test.ts   # one test file
pnpm --filter @corex/ui exec vitest run -t "collapses the sidebar"    # one test by name
pnpm --filter @corex/school dev    # web 3000, school 3001, clinic 3002, finance 3003, admin 3008, loyalty 3010, church 3012, hotel 3015, tools 3022
pnpm test:e2e                      # Playwright + axe; needs `pnpm build` first
pnpm test:e2e --project=clinic     # one app
pnpm format                        # Prettier (with Tailwind class sorting)
pnpm db:local:start | stop | status | check   # local Supabase (Docker)
pnpm --filter @corex/db test:db    # database integration tests (needs the local stack)
pnpm db:provision | db:migrate | db:migrate:all | db:backup | db:restore   # see docs/database.md, docs/restore.md
pnpm school:import --schema <name> --file <csv>   # students from Excel (docs/import-students.md)
pnpm demo:seed --demo college|highschool|clinic|finance|loyalty|church|hotel   # rebuild a public demo (docs/demos.md)
pnpm clinic:features --schema <name> [--add <list>|all] [--remove <list>]   # what a hospital or clinic bought
pnpm hotel:features --schema <name> [--add <list>|all] [--remove <list>]   # what a hotel bought
pnpm finance:package --schema <name> [--set basic|business|ngo] [--devices <number>]   # what a client of Finance bought
pnpm admin:invite | admin:reset-authenticator | admin:verify-log | admin:schedule   # Corex Admin (apps/admin/README.md)
```

Lint runs with `--max-warnings=0`. App `typecheck` runs `next typegen` first.

## Architecture

pnpm workspaces + Turborepo. Workspace packages ship TypeScript source (no build step); apps compile them via `transpilePackages`.

- `packages/config`: shared tooling. `tsconfig/*` (strict, `noUncheckedIndexedAccess`), `eslint` (Next core-web-vitals + type-aware typescript-eslint + jsx-a11y strict; no `any`, no `console`), `vitest` (`corexVitest({ environment })`, resolves tsconfig paths), `next` (`withCorex(config, csp)` adds CSP/HSTS/nosniff/Referrer-Policy/Permissions-Policy/frame-ancestors and transpiles `@corex/ui`). Plain `.mjs` with JSDoc types.
- `packages/ui`: the Corex design system.
  - `src/styles/theme.css` is the Tailwind v4 theme. It removes Tailwind's default palette (`--color-*: initial`), so only Corex tokens exist (`bg-primary`, `text-ink`, `bg-accent text-accent-foreground`, `text-muted`, `bg-surface`, `border-border-strong`, ...). A new color must be added here, to `extendTailwindMerge` in `src/lib/utils.ts`, and to the contrast pairs in `src/lib/contrast.test.ts`. Note `muted` is the secondary text color and `accent` is the orange CTA (not shadcn's meanings).
  - `src/components/*`: shadcn/ui-pattern components rewritten for Corex tokens; import by path (`@corex/ui/components/button`). `accent` buttons are for the single primary CTA and use dark text (`#1B0A02`).
  - `src/shell/*`: `AppShell` used by every product app (full-width top bar, dark collapsible sidebar on md+, bottom bar with a "More" sheet below md, online/offline badge with pending-sync count, user menu, skip link). Nav items carry icon elements (not components) so Server Components can pass them. Uses `next/link` and `usePathname`, so typed routes are off in the apps.
  - Tables use `TABLE_HEAD` (dark heading) from `src/components/table.tsx`. `src/components/opener.tsx` is the opening screen on phones, first in the staff layouts; it never shows in automated browsers unless the test hides `navigator.webdriver` (`e2e/school/opener.spec.ts`).
  - `src/fonts.ts`: Inter and Plus Jakarta Sans through `next/font`; put `fontVariables` on `<html>`.
- `packages/product`: server and page code shared by School, Clinic and Finance (not Admin): `createProduct` (session, roles, settings, `runAction`, offline sync), `createSignIn`, `ActionForm` and the other form and page components, report tables and exports, `selectAll`/`selectIn`. Each app binds it once in `lib/product.ts` and `lib/sign-in.ts`; change shared behavior here, not in one app. `src/subscription.ts` asks Corex Admin until when the client is paid (`COREX_SYSTEM_ID`; SPEC-ADMIN.md 9.8): `runAction` and sync refuse when viewing only, `getSession` sends a closed system to `/closed`; a page or action for people without an account must call `requireNotClosed()` or `closedForGuests()` itself. The database API returns at most 1,000 rows without an error, so any list or total that can grow past that must use `selectAll` with a unique order.
- `apps/school|clinic|finance`: Next.js App Router. `app/(app)/layout.tsx` wraps pages in `AppShell`; `lib/shell.tsx` holds the nav plus `getOrg()`/`getCurrentUser()` placeholders that Phase 3 replaces with the schema's `settings` row and Supabase Auth memberships (CORE-01). `[section]` pages are static placeholders until each phase builds them. One codebase per product; each client and demo is a separate deployment configured by env vars (`.env.example`), and school picks `EDITION=college|highschool`.
- Offline (SPEC.md 10, `docs/offline.md`): `@corex/core/offline` (Dexie outbox), `/offline/react` (`OfflineProvider`, `useOffline`, `clearOfflineData`), `/offline/transport` and `/offline/server` (`receiveOutboxItem`). Each product app wraps the shell in `components/offline-shell.tsx`, stores synced records in `app/(app)/sync-actions.ts` (access re-checked, inserts ignore duplicates), and marks offline-capable forms with `<ActionForm offline="...">` registered in `lib/offline-forms.ts`; rules shared by online and offline saves live in `lib/schemas.ts`. Serwist: `app/sw.ts` served by `app/serwist/[path]/route.ts`, `app/manifest.ts`, `app/~offline`.
- `apps/admin`: Corex Admin, the internal back office (`docs/SPEC-ADMIN.md`, which wins over SPEC.md for this app; build order in its Section 14, one block at a time with the owner's approval of each block's plan). Data in `corex_web` (migration target `admin`). Sign-in: email or username, password, then an authenticator code (Supabase TOTP) or a trusted device; `admin_sessions` keyed by the JWT `session_id` gates middleware, server actions (`lib/action.ts` `runAction`) and RLS. Service-role writes name the acting admin in the `x-corex-actor` header for the activity log (core `audit_events`, extended with a hash chain in `packages/db/admin/migrations`).
- `apps/admin-android`: Corex Admin for Android (`docs/admin-android-plan.md`, owner guide `docs/admin-android.md`), plain Kotlin and AndroidX, built with its Gradle wrapper (not part of pnpm/Turborepo): a WebView limited to the admin's origin with a native app lock (face, fingerprint or PIN), setup, offline and update screens; it calls `/api/app/device` with the WebView's cookies. CI `admin-android.yml` runs lint, unit tests and builds and never publishes an APK; the owner signs releases.
- `apps/loyalty`: Corex Loyalty, stamp cards for restaurants and other businesses (`docs/loyalty-plan.md` with rules LOY-01 to LOY-13, `apps/loyalty/README.md`). Staff sign in like in the other products; guests never do: a hashed cookie secret (`lib/guest.ts`) and service-role `guest_*` functions. The rules are in the database (`packages/db/loyalty`).
- `apps/clinic` is sold as **Hospital & Clinic Management** (`docs/clinic-plan.md` with rules CLN-09 to CLN-33, audit in `docs/audits/hospital.md`). Every optional part is a feature: Corex decides what a client bought (`pnpm clinic:features`), the client's Admin switches it on (`requireFeature`, database `feature_on(id)`). Patients book on `/book` without an account (service-role `online_*` functions). Only the pages in `lib/offline-pages.ts` may stay on the device.
- `apps/finance` is sold as **Accounting & Finance Management** (`docs/finance-plan.md` with rules FIN-01 to FIN-108, audit in `docs/audits/finance.md`): double entry in the database, every amount in the smallest unit of its currency. Money moves only through functions in `packages/db/finance`; a mistake is corrected with a new entry, never changed. All words are in `apps/finance/words`. Corex sets the package (`requirePart`, database `require_feature(id)`); an auditor only reads, until a last day (`READERS`, `WriteLink`, `Writes`). An allowed device works without internet from an encrypted copy (`lib/books`).
- `apps/church`: Corex Church (`docs/church-plan.md` with rules CHU-01 to CHU-22, `apps/church/README.md`). Every row belongs to a branch and the database shows each person only their own (`my_branches()`); a church with one branch never sees the word (`lib/branches.ts`; the Playwright project `church-branches` runs a church with three). All writes go through functions in `packages/db/church`. Shared with Loyalty in `packages/product`: camera scanner, QR codes, SMS and phone secrets.
- `apps/hotel`: Corex Hotel (`docs/hotel-plan.md` with rules HOT-01 to HOT-22, `apps/hotel/README.md`), sold as Hotel & Guesthouse Management. All writes go through functions in `packages/db/hotel`; whatever takes a room for a night is a row in `room_nights`, whose primary key is room and night. Optional parts are features as in Clinic (`requireFeature`, `feature_on(id)`). A chosen front desk computer works without internet on its own pages (`components/offline`, `lib/offline`; the Playwright project `hotel-offline`; `hotel-ended` runs a hotel whose subscription ended).
- `apps/tools`: Corex Tools, free tools without an account (`docs/tools-plan.md` with rules TOOL-01 to TOOL-23 and ACC-01 to ACC-09, `apps/tools/README.md`). Nothing a person types or opens may leave the device: no route may accept a document, and everything is saved through `lib/store.ts`.
- `apps/web`: marketing site (Phase 4). Contact details live in `content/site.ts`; all copy goes in typed content files under `content/`. Motion and Lenis are allowed here only.
  - Business Hub at `/hub` (`docs/business-hub-plan.md`): guides and calculators are code (`content/hub`), templates and handbooks are published in Corex Admin (SPEC-ADMIN.md 8.3) and read through `lib/hub/store.ts`. Pages in `app/hub/(tools)` are ready-made and refreshed every 2 minutes; pages behind a secret link are in `app/hub/(link)`. Never commit a workbook or the text of a paid file.
- `e2e/`: Playwright projects per app (`playwright.config.ts` starts each built app). `e2e/helpers.ts` enforces zero serious/critical axe violations (WCAG 2.2 AA tags), no horizontal overflow and 44px touch targets at 360/390/768/1440px.
- `packages/db`: per-client schemas (SPEC.md 4). Scripts are TypeScript run directly by Node 22 (relative imports use `.ts` extensions, erasable syntax only). `core/migrations` apply to every schema, then `<product>/migrations`; files use `{{schema}}` and are immutable once applied (checksummed). `0002_access.sql` defines `has_role`/`is_member`/`is_admin` and the grant model (no anon, RLS-only `authenticated`); products add their own role policies. `0003_audit.sql` provides `enable_audit(table)`, which every product business table must call (CORE-03), and `audit_row_visible()` that products may override. `demo/migrations` is a demo-only layer (`is_seed` guard, locked settings and users, rate-limit counters) applied by `pnpm demo:seed` to the public demo schemas only (`loyalty-demo`, `church-demo`, `clinic-demo` and `hotel-demo` migrations after it, for those demos); demo accounts live in `packages/core/src/demo.ts`. Unit tests are `*.test.ts`; `*.db.test.ts` run against the local stack and act as real `anon`/`authenticated` users (`test/helpers.ts`: `asUser`, `createTestUser`).
- `supabase/`: local development stack only. Client schemas are migrated by `packages/db`, never by the CLI's migration system. Keep `[auth.email] enable_signup = true` (false disables email login); public sign-up is off through `[auth]`.

## Conventions

- Working rule from the owner (autopilot, 2026-12-23; replaces the earlier rule): build, test, push and merge phase after phase without waiting. At the end of every phase, audit it like a senior engineer (bugs, security, similar faults elsewhere), fix what is found, then start the next. Think decisions through and make them, minor and major, and add each to `docs/decisions.md` in plain words. The owner's own tasks and the review of those decisions go in the last phase (`docs/owner-todo.md`). Leave to the owner, without stopping other work: spending money, passwords and keys, messages to real people, deleting real client data, prices and contracts. Keep chat updates short.
- Run the full database tests (`pnpm --filter @corex/db test:db`) and check that CI on GitHub is green at the end of every block, not only the tests of the changed part.

- Vercel's free plan allows about 100 deployments a day and every push to `main` uses six (seven once the Loyalty demo has its project). Merge finished phases, not single commits; after a merge check the commit status on GitHub before running **Demo reset**, which needs the new pages to be live.
- Conventional Commits, one commit per block. Never force-push or rewrite pushed history.
- Accessibility, security headers, contrast and touch-target checks are part of every "done"; extend the e2e suite for new pages.
- No em-dash style decoration in UI copy; keep the mockup's copy and section order.

## Cloud sessions

`.claude/install-skills.sh` installs the design, security, brevity, copywriting, SEO, Excel and React skills the owner chose (`docs/skills.md`); run it before design work or a security audit.

`.claude/hooks/session-start.sh` installs dependencies and starts `dockerd` (it does not run by default in the container). Supabase images come from Docker Hub (`SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io`) because `public.ecr.aws` is rate-limited there. Playwright must stay on 1.63.x to match the preinstalled Chromium.
