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
for s in differential-review sharp-edges variant-analysis fp-check supply-chain-risk-auditor; do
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

# Second group, chosen by the owner on 24 December 2026.
# The same rule: guidance only. No hooks, no installers, no sample videos.
R="$(fetch vercel-labs/agent-skills 18e8440f8e9eebe072fe1617bf19af957e942a97)"
add "$R/skills/react-best-practices" vercel-react-best-practices

# Guidance only: the command-line program it describes is a separate install.
R="$(fetch vercel-labs/agent-browser 4afc37cda839e2b6c6811c8967cfea98e8193492)"
add "$R/skills/agent-browser" agent-browser

R="$(fetch obra/superpowers 522986dabe61efd8bee711a6ffe30df679cf6195)"
add "$R/skills/brainstorming" brainstorming

R="$(fetch mattpocock/skills 688f28b1fffc493a91d0d92f4a41ec1a8a853194)"
for s in grill-me grilling; do add "$R/skills/productivity/$s" "$s"; done

# Both SEO sources have a skill called seo-audit, so this one gets a longer name.
R="$(fetch coreyhaines31/marketingskills 52e78c716af775e50b80f72025413872aa0b09b5)"
mv "$R/skills/seo-audit" "$R/skills/marketing-seo-audit"
sed -i 's/^name: seo-audit$/name: marketing-seo-audit/' "$R/skills/marketing-seo-audit/SKILL.md"
for d in "$R"/skills/*/; do add "${d%/}" "$(basename "$d")"; done

R="$(fetch AgriciDaniel/claude-seo f599db7b1f4dbc3208ae0991792fc4b52181290a)"
for d in "$R"/skills/*/; do add "${d%/}" "$(basename "$d")"; done

R="$(fetch anthropics/skills 719bc4d770751e89b8937629f83a2f87bcdef070)"
for s in xlsx frontend-design; do add "$R/skills/$s" "$s"; done

R="$(fetch skillsaas/microsoft-excel 72394b7bd320ee3933e98b2aec47fbbf28473292)"
rm -rf "$R/.git" "$R/.github" "$R/tests"
add "$R" microsoft-excel

R="$(fetch iamaanahmad/agents-video-editing-skills 263d96de152fb725e8e01b4c7d44ee4f02a0b8a7)"
for d in "$R"/skills/*/; do add "${d%/}" "$(basename "$d")"; done

R="$(fetch social-media-skills/video-editing-skill f94d0517d717de281ee23569094aac616d32f4ef)"
rm -rf "$R/skills/video-editing-skill/examples"
add "$R/skills/video-editing-skill" video-editing-skill

# These need DaVinci Resolve Studio on the same computer. The license (CC BY-NC 4.0)
# does not allow use in anything that is sold: see docs/skills.md.
R="$(fetch appariciojunior/video-editor-skills 6709678d7d5b169149e13480428e12b0f09a47f0)"
for d in "$R"/skills/*/; do add "${d%/}" "$(basename "$d")"; done

R="$(fetch LottieFiles/motion-design-skill d77a9fc8cb371cab1ba5420df5bfd232cd14c9bb)"
add "$R/skills/motion-design" motion-design

R="$(fetch haidrrrry/claude-remotion-skill f76b998b8835f4f5a89e2485b531497dffc0c407)"
add "$R/remotion-motion-graphics" remotion-motion-graphics
