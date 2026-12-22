# Corex Digital Solutions

Monorepo for the Corex MVP: the marketing website and three business systems (School, Clinic, Finance), each testable in a live demo before purchase.

- Build specification: [`docs/SPEC.md`](docs/SPEC.md)
- Website design mockup: [`docs/mockup/`](docs/mockup/) (read-only design reference)
- **Where things stand and what is next:** [`PROGRESS.md`](PROGRESS.md) (also the build log, decisions and open questions)
- What only the owner can do, in order: [`docs/owner-todo.md`](docs/owner-todo.md)

## Layout

| Path                 | What it is                                                                 |
| -------------------- | -------------------------------------------------------------------------- |
| `apps/web`           | Marketing website                                                          |
| `apps/school`        | School Management System (`EDITION=college` or `highschool`)               |
| `apps/clinic`        | Clinic Management System                                                   |
| `apps/finance`       | Financial Management System                                                |
| `apps/admin`         | Corex Admin, the internal back office (`docs/SPEC-ADMIN.md`)               |
| `apps/admin-android` | Corex Admin for Android, built in Android Studio (`docs/admin-android.md`) |
| `packages/config`    | Shared TypeScript, ESLint, Prettier, Vitest and Next.js config             |
| `packages/ui`        | Corex theme tokens, shadcn/ui components, app shell                        |
| `packages/db`        | Client schemas: migrations, provisioning, backups, RLS, audit              |
| `supabase/`          | Local Supabase stack config (development only)                             |
| `e2e/`               | Playwright end-to-end and accessibility tests                              |
| `docs/`              | Specification, mockup and operations notes                                 |

## Requirements

- Node.js 22 (`.nvmrc`)
- pnpm 10 (`corepack enable`)
- Docker (for the local Supabase stack)

## Common commands

```bash
pnpm install          # install all workspaces
pnpm dev              # run every app in development
pnpm --filter @corex/web dev   # run one app
pnpm lint             # ESLint
pnpm typecheck        # TypeScript
pnpm test             # Vitest unit tests
pnpm build            # production builds
pnpm test:e2e         # Playwright (builds must exist)
pnpm check            # format, lint, typecheck, test, build
```

App ports in development: web 3000, school 3001, clinic 3002, finance 3003, admin 3008.

Database scripts (see [`docs/database.md`](docs/database.md)):

```bash
pnpm db:provision --schema <name> --product <school|clinic|finance> --org "<name>" --admin-email <email>
pnpm db:migrate --schema <name> --product <product>
pnpm db:migrate:all --product <product>
pnpm db:backup --schema <name> --project <label>
pnpm db:restore --schema <name> --project <label> --confirm <name>
pnpm --filter @corex/db test:db      # database tests (needs pnpm db:local:start)
```

See each app's and package's `README.md` for details, and [`docs/local-dev.md`](docs/local-dev.md) for the local database.

Guides: [deploying](docs/deploy.md) (Vercel and Docker), [offline use](docs/offline.md), [restoring a backup](docs/restore.md), [handing a system over to a client](docs/handover.md), [demos](docs/demos.md), [using Corex Admin](docs/admin-guide.md), [the Android app](docs/admin-android.md).
