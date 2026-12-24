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

All of these are pinned by commit in `.claude/install-skills.sh`.

| Source                                                                                    | What it is for                         | Installed                                     |
| ----------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------- |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills)                   | React and Next.js speed                | `vercel-react-best-practices`                 |
| [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser)                 | Browser testing                        | `agent-browser` (guidance only)               |
| [obra/superpowers](https://github.com/obra/superpowers)                                   | Planning                               | `brainstorming`                               |
| [mattpocock/skills](https://github.com/mattpocock/skills)                                 | Testing a plan with hard questions     | `grill-me`, `grilling`                        |
| [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills)         | Marketing, copy, offers and conversion | all; its `seo-audit` is `marketing-seo-audit` |
| [AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo)                     | Search engines                         | all main skills, no extensions                |
| [anthropics/skills](https://github.com/anthropics/skills)                                 | Excel files and page design            | `xlsx`, `frontend-design`                     |
| [skillsaas/microsoft-excel](https://github.com/skillsaas/microsoft-excel)                 | Excel files                            | `microsoft-excel`                             |
| [agents-video-editing-skills](https://github.com/iamaanahmad/agents-video-editing-skills) | Video and motion graphics              | all                                           |
| [video-editing-skill](https://github.com/social-media-skills/video-editing-skill)         | Cutting talking videos                 | `video-editing-skill`, no sample videos       |
| [video-editor-skills](https://github.com/appariciojunior/video-editor-skills)             | DaVinci Resolve Studio                 | all; they need that program on the computer   |
| [LottieFiles/motion-design-skill](https://github.com/LottieFiles/motion-design-skill)     | Movement on pages                      | `motion-design`                               |
| [claude-remotion-skill](https://github.com/haidrrrry/claude-remotion-skill)               | Videos made with code                  | `remotion-motion-graphics`                    |

**Licenses:** most are MIT or Apache-2.0. The exception is `video-editor-skills`, which is
CC BY-NC 4.0: it may not be used in anything that is sold. Do not use it for Corex or client
work without the author's permission. Use the other video skills instead.

Programs that some of these skills describe are not installed: the `agent-browser` command,
Remotion, FFmpeg, Whisper and DaVinci Resolve. Install one only when a task needs it.

## Left out on purpose

- **Hooks** (code that runs by itself) from every source.
- **Impeccable's launcher**, which downloads and runs a program.
- **taste-skill's scripts and example pictures** (about 100 MB).
- The other Trail of Bits skills, which are for other languages and tools.

## Rules

- Each source is pinned to the version that was read first. Read the changes before moving a pin.
- Corex colors, the approved mock-ups and `docs/SPEC.md` win over a skill's advice.
- Caveman is for chat only, never for documents, code, questions or warnings.
