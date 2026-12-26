# Corex Tools (`apps/tools`)

Free tools for everyone: QR codes, invoices and receipts, CVs and PDF files. Plan and rules (TOOL-xx, ACC-xx): `docs/tools-plan.md`.

## Run

```bash
pnpm --filter @corex/tools dev                           # http://localhost:3022
```

## How it fits together

- **Nothing a person types or opens may leave the device (TOOL-01).** There is no server action or route that takes a document. Tools are client components; pages are static.
- `lib/store.ts`: the only place that saves. IndexedDB `corex-tools`, shelves `drafts` and `documents`. A phone saves at once; a computer asks first (`components/own-computer.tsx`). `lib/use-draft.ts` is the hook for forms. A new draft gets a name in `lib/kept-items.ts`, for the list before clearing.
- `app/sw.ts`, `lib/offline.ts`, `components/keep-offline.tsx`: a tool that was opened once works without internet. Nothing is loaded ahead. `lib/warm.ts` loads the parts a tool needs at the end, right after the page is ready.
- `lib/draw`: the drawing engine. A look is a function that puts blocks (`layout.ts`) on a `Sheet` and gives back pages; `canvas.ts`, `svg.ts` and `pdf.ts` draw the same pages. Every text says which box it comes from (`from`), or `fixed:` and why. The letters are in `public/fonts`, made by `scripts/make-fonts.py`; a change needs a new version number in that script and in `lib/draw/fonts.ts`, because browsers keep the files for good.
- `lib/qr/posters.ts`: the 8 looks of the poster and the table card, one function each. `poster-words.ts` holds the first texts and which text belongs to which look.
- `lib/invoice`: `draft.ts` (what a document is, and what the next one starts with), `sums.ts` (whole cents), `words.ts`, `troubles.ts` (what to put right, and where), `boxes.ts` (the box behind every text on the paper), `looks.ts` (12 looks for both kinds, 8 tables), `use-work.ts` (the open documents and the list). Screens: `components/invoice`, one page with steps behind the `#`.
- `lib/cv`: `draft.ts` (one CV, its order and hidden parts, words to tap), `boxes.ts` (the box behind every text), `advice.ts` (tips, never faults), `looks.ts` (16 looks from one list of settings), `word.ts` (the Word file, packed by `lib/zip.ts`). The help texts are in `content/cv.ts`; `content/cv-steps.ts` stays small because the front page loads it. Screens: `components/cv`.
- `lib/pdf`: the five PDF jobs. `read.ts`, `copy.ts` and `build.ts` make the new file from the pages of the old ones with pdf-lib's reader, always in the background (`worker.ts`, called through `work.ts`); an opened file is never changed or saved. `pictures.ts` draws pages with pdf.js. `limits.ts` holds the limits, `use-list.ts` the list with "Undo". Both packages load only when a file is opened; no other tool may import them (`weight.spec.ts` checks it). Letters that some PDFs expect are served from `/pdf-files/<version>`, straight from the package. Screens: `components/pdf`, all in the frame `pdf-shell.tsx`.
- `lib/make-backup.ts` writes the backup file and is small, because "Clear everything" offers it on every page; `lib/backup.ts` reads one back.
- Checks of saved work use `zod/mini`, never `zod`: every page loads them. Only the server uses the full one.
- `content/art`: pictures for the front page, made by the tools themselves. When a look changes, `lib/art.test.ts` fails; make them again with `UPDATE_ART=1 pnpm --filter @corex/tools exec vitest run lib/art.test.ts`.
- `lib/errors.ts`: every problem a person can meet, with the next step.
- **Accounts (ACC-xx).** The browser talks to one address, `app/api/account/[job]/route.ts`: POST, at most 4 KB, only from Corex Tools' own pages, and only the fields listed in `lib/server/requests.ts`. `lib/server/accounts.ts` is the only file that touches the database, through the `tools_*` functions of `packages/db/admin/migrations/0022_tools.sql`. `lib/server/mail.ts` sends the code. No page may import from `lib/server`; a test checks it.
- `lib/account.ts`: who is signed in, for the pages. The proof is a cookie that scripts cannot read; the kept name and end date only serve the screens and downloads without internet. `askServer` is the only place in the browser that sends something. A finished page asks `useAccount()` and draws the line when nobody is signed in; `components/account/join.tsx` is the sign-up that any tool can show.
- `content/privacy.ts`: the privacy page. Change it together with what is stored.
- **Search and sharing.** `content/about.ts` holds the title and description of every tool, "How it works" and the questions; `lib/seo.ts` makes the page's data for search engines from it. `app/share/[picture]` draws the pictures for WhatsApp while the app is built. A new page that may be found goes into `publicPages`. Change the answers together with the tool.
- `components/tool-link.tsx`: links without preloading. Use it in place of `next/link`.

## Test

```bash
pnpm --filter @corex/tools test
node scripts/school-env.mjs --app tools --schema e2e_tools   # once, needs `pnpm db:local:start`
pnpm --filter @corex/tools build && pnpm test:e2e --project=tools
```

`e2e/tools/network.ts` runs the browser through a counter outside of it, so requests of workers and beacons are seen too. `network.spec.ts` plants leaks to prove that the test finds them. `weight.spec.ts` holds the size limits. The accounts are tested on the schema `e2e_tools`, with `e2e/tools/fake-mail.mjs` in place of the email service.
