#!/usr/bin/env bash
# Installs the ddolmeng-mode skill and the `ddolmeng` CLI.
# Usage: curl -fsSL https://raw.githubusercontent.com/sisyphuslabs/omo-dori-mode-experimental/main/install.sh | bash
# Needs: git, bun 1.3+. Optional env: DDOLMENG_SRC (clone dir), SKILLS_DIR (where your agent loads skills).
set -euo pipefail

repo="https://github.com/sisyphuslabs/omo-dori-mode-experimental.git"
src="${DDOLMENG_SRC:-$HOME/.ddolmeng/src}"
skills="${SKILLS_DIR:-$HOME/.agents/skills}"

command -v bun >/dev/null || { echo "bun is required: https://bun.sh" >&2; exit 1; }
command -v git >/dev/null || { echo "git is required" >&2; exit 1; }

if [ -d "$src/.git" ]; then git -C "$src" pull --ff-only --quiet; else git clone --quiet --depth 1 "$repo" "$src"; fi

mkdir -p "$skills"
if [ -e "$skills/ddolmeng-mode" ] && [ ! -L "$skills/ddolmeng-mode" ]; then
  echo "$skills/ddolmeng-mode exists and is not a link; leaving it alone" >&2
else
  ln -sfn "$src/skills/ddolmeng-mode" "$skills/ddolmeng-mode"
fi

(cd "$src/skills/ddolmeng-mode/scripts" && bun install --silent && bun link --silent)

mkdir -p "$HOME/.ddolmeng"
[ -f "$HOME/.ddolmeng/config.json" ] || cp "$src/skills/ddolmeng-mode/references/config.example.json" "$HOME/.ddolmeng/config.json"

echo "Installed. Skill: $skills/ddolmeng-mode  CLI: ddolmeng  Config: ~/.ddolmeng/config.json"
echo "Next: edit ~/.ddolmeng/config.json, then tell your agent: Ddolmeng mode"
