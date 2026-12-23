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

## Left out on purpose

- **Hooks** (code that runs by itself) from every source.
- **Impeccable's launcher**, which downloads and runs a program.
- **taste-skill's scripts and example pictures** (about 100 MB).
- The other Trail of Bits skills, which are for other languages and tools.

## Rules

- Each source is pinned to the version that was read first. Read the changes before moving a pin.
- Corex colors, the approved mock-ups and `docs/SPEC.md` win over a skill's advice.
- Caveman is for chat only, never for documents, code, questions or warnings.
