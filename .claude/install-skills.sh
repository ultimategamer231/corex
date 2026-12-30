#!/usr/bin/env bash
# Installs the third-party design, security and brevity skills the owner chose, for this
# machine's user only. See docs/skills.md. Each source is pinned to the commit that was read
# before it was allowed in: read the changes before moving a pin.
# Only guidance is installed. Hooks (code that runs by itself) are left out.
set -euo pipefail

DEST="${HOME}/.claude/skills"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$DEST"

fetch() { # owner/repo commit
  local dir="$WORK/${1//\//_}"
  git init -q "$dir"
  GIT_LFS_SKIP_SMUDGE=1 git -C "$dir" fetch -q --depth 1 "https://github.com/$1" "$2"
  git -C "$dir" checkout -q FETCH_HEAD
  echo "$dir"
}

add() { # folder name
  rm -rf "${DEST:?}/$2"
  cp -r "$1" "$DEST/$2"
  echo "installed $2"
}

R="$(fetch nextlevelbuilder/ui-ux-pro-max-skill da1055ec70df4e4945eb4250e13aeacc01411ae7)"
rm -rf "$R/.claude/skills/ui-ux-pro-max/scripts/tests"
add "$R/.claude/skills/ui-ux-pro-max" ui-ux-pro-max

# The launcher downloads and runs a program, so only the written guidance is kept.
R="$(fetch pbakaus/impeccable e5dff61ece40654c2c8e7eb0b8149eab3c3b25f7)"
rm -rf "$R/.claude/skills/impeccable/scripts"
add "$R/.claude/skills/impeccable" impeccable

R="$(fetch emilkowalski/skills 82d613b20ae1ef6e8c1951232d8f8edabf784f95)"
for s in emil-design-eng animate review-animations; do add "$R/skills/$s" "$s"; done

# Without its Stop hook, and without 100 MB of example pictures.
R="$(fetch leonxlnx/taste-skill bada7b70eb0c0f0d59ebfeac5c3022d54646b0eb)"
T="$R/skills/taste-skill"
rm -rf "$T/assets" "$T/scripts"
sed -i '/^hooks:$/,/^---$/{/^---$/!d}' "$T/SKILL.md"
if grep -q '^hooks:' "$T/SKILL.md"; then echo "taste-skill still has a hook" >&2; exit 1; fi
add "$T" design-taste-frontend

R="$(fetch trailofbits/skills c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5)"
for s in differential-review sharp-edges variant-analysis fp-check supply-chain-risk-auditor \
  property-based-testing; do
  add "$R/plugins/$s/skills/$s" "$s"
done
# This one is a command with reference files, not a skill: keep the references.
mkdir -p "$R/insecure"
cp -r "$R/plugins/insecure-defaults/references" "$R/insecure/references"
cat > "$R/insecure/SKILL.md" <<'SKILL'
---
name: insecure-defaults
description: "Reference patterns for finding insecure default configuration: fallback secrets, default credentials, fail-open checks, weak crypto, permissive access and debug leakage. Use during a security audit."
---

Read the matching file in `references/` (Trail of Bits), search the code for its patterns, and
trace each match to the security decision it reaches before reporting it.
SKILL
add "$R/insecure" insecure-defaults

R="$(fetch juliusbrussee/caveman c5fea1e0b4f1a619f1c92f0ca5faa78d746bff97)"
add "$R/skills/caveman" caveman

# Second group, chosen by the owner on 24 December 2026 and shortened the same day to what
# the website and the Business Hub need: React, page design, Excel, copywriting and SEO.
# The same rule: guidance only. No hooks and no installers.
R="$(fetch vercel-labs/agent-skills 18e8440f8e9eebe072fe1617bf19af957e942a97)"
add "$R/skills/react-best-practices" vercel-react-best-practices

R="$(fetch anthropics/skills 719bc4d770751e89b8937629f83a2f87bcdef070)"
for s in xlsx frontend-design; do add "$R/skills/$s" "$s"; done

R="$(fetch skillsaas/microsoft-excel 72394b7bd320ee3933e98b2aec47fbbf28473292)"
rm -rf "$R/.git" "$R/.github" "$R/tests"
add "$R" microsoft-excel

R="$(fetch coreyhaines31/marketingskills 52e78c716af775e50b80f72025413872aa0b09b5)"
for s in copywriting copy-editing; do add "$R/skills/$s" "$s"; done

R="$(fetch AgriciDaniel/claude-seo f599db7b1f4dbc3208ae0991792fc4b52181290a)"
for s in seo seo-audit seo-content seo-local seo-page seo-schema seo-technical; do
  add "$R/skills/$s" "$s"
done

# Third group, chosen by the owner on 30 December 2026 for Accounting & Finance Management:
# guidance on accounts, closing and Postgres. Text only.
R="$(fetch anthropics/knowledge-work-plugins cda82fc853026cda5cfac488ea6d931cf5c89859)"
for s in financial-statements reconciliation close-management journal-entry-prep; do
  add "$R/finance/skills/$s" "$s"
done

R="$(fetch supabase/agent-skills c9be0e931b7930f7d02126d04774d904c381e7d7)"
add "$R/skills/supabase-postgres-best-practices" supabase-postgres-best-practices
