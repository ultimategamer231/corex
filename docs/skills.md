# Skills used in this project

Written guidance that Claude reads for design, security and short writing. The owner chose
them. They are not part of the products and never reach a client.

**Install in a new session:** `.claude/install-skills.sh` (about 10 seconds). They go into the
user's own folder (`~/.claude/skills`), not into this repository.

| Source                                                                   | Skills installed                                                                                                       | Commit    | License            |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | --------- | ------------------ |
| [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `ui-ux-pro-max`                                                                                                        | `da1055e` | MIT                |
| [Impeccable](https://github.com/pbakaus/impeccable)                      | `impeccable`                                                                                                           | `e5dff61` | Apache-2.0         |
| [Emil Kowalski](https://github.com/emilkowalski/skills)                  | `emil-design-eng`, `animate`, `review-animations`                                                                      | `82d613b` | MIT                |
| [taste-skill](https://github.com/leonxlnx/taste-skill)                   | `design-taste-frontend`                                                                                                | `bada7b7` | MIT                |
| [Trail of Bits](https://github.com/trailofbits/skills)                   | `differential-review`, `sharp-edges`, `variant-analysis`, `fp-check`, `supply-chain-risk-auditor`, `insecure-defaults` | `c8b8821` | CC BY-SA 4.0       |
| [Caveman](https://github.com/juliusbrussee/caveman)                      | `caveman`                                                                                                              | `c5fea1e` | Apache-2.0 and MIT |

## Second group, chosen on 24 December 2026

For the website and the Business Hub. The list was longer at first and was shortened the same day. All of these are pinned by commit in `.claude/install-skills.sh`, and all are MIT or Apache-2.0 (see each source for its terms).

| Source                                                                            | What it is for              | Installed                                                                                 |
| --------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------- |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills)           | React and Next.js speed     | `vercel-react-best-practices`                                                             |
| [anthropics/skills](https://github.com/anthropics/skills)                         | Excel files and page design | `xlsx`, `frontend-design`                                                                 |
| [skillsaas/microsoft-excel](https://github.com/skillsaas/microsoft-excel)         | Excel files                 | `microsoft-excel`                                                                         |
| [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | Page text                   | `copywriting`, `copy-editing`                                                             |
| [AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo)             | Search engines              | `seo`, `seo-audit`, `seo-content`, `seo-local`, `seo-page`, `seo-schema`, `seo-technical` |

## Third group, chosen on 30 December 2026

For Accounting & Finance Management. Text only: none of them has a script, a hook or a call to another service. Pinned like the others.

| Source                                                                                    | What it is for              | Installed                                                                          | License      |
| ----------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------- | ------------ |
| [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins) | Accounts and closing        | `financial-statements`, `reconciliation`, `close-management`, `journal-entry-prep` | Apache-2.0   |
| [supabase/agent-skills](https://github.com/supabase/agent-skills)                         | Fast and safe database work | `supabase-postgres-best-practices`                                                 | MIT          |
| [trailofbits/skills](https://github.com/trailofbits/skills)                               | Tests with random numbers   | `property-based-testing`                                                           | CC BY-SA 4.0 |

They are written for large American companies. The plan of the product and a real accountant come first.

## Left out on purpose

- **All video skills.** No product needs them. One of them, `video-editor-skills`, is CC BY-NC 4.0 and may not be used in anything that is sold.
- **Planning, browser and general marketing skills,** which were installed for one day and not needed.
- **Hooks** (code that runs by itself) from every source.
- **Impeccable's launcher**, which downloads and runs a program.
- **taste-skill's scripts and example pictures** (about 100 MB).
- The other Trail of Bits skills, which are for other languages and tools.

## Rules

- Each source is pinned to the version that was read first. Read the changes before moving a pin.
- Corex colors, the approved mock-ups and `docs/SPEC.md` win over a skill's advice.
- Caveman is for chat only, never for documents, code, questions or warnings.
