#!/usr/bin/env bash
# Installs the ddolmeng-mode skill, the `ddolmeng` CLI, the thread helpers, KakaoTalk (lazykatok from the
# floweredao fork) and, on macOS, the herdr server LaunchAgent.
# Usage: curl -fsSL https://raw.githubusercontent.com/floweredao/ddolmeng-mode/main/install.sh | bash
# Needs: git, bun 1.3+. For KakaoTalk: cargo (rustup). Optional env: DDOLMENG_SRC (clone dir), SKILLS_DIR
# (where your agent loads skills), LAZYKATOK_SRC (lazykatok checkout, default ~/src/lazykatok).
# Secrets are never written here: the Discord token comes from DDOLMENG_DISCORD_TOKEN or agent-messenger's
# login, the KakaoTalk classifier key from the Keychain (see references/kakao.md).
set -euo pipefail

repo="https://github.com/floweredao/ddolmeng-mode.git"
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
ref="$src/skills/ddolmeng-mode/references"
[ -f "$HOME/.ddolmeng/config.json" ] || cp "$ref/config.example.json" "$HOME/.ddolmeng/config.json"
[ -f "$HOME/.ddolmeng/kakao-filter.config.json" ] || cp "$ref/kakao-filter.config.json" "$HOME/.ddolmeng/kakao-filter.config.json"

# Thread helpers used by lanes and hooks. Existing files are left alone.
if [ ! -e "$HOME/.ddolmeng/thread-send.sh" ]; then
  printf '%s\n' '#!/bin/bash' '# usage: thread-send.sh <discord:THREAD|THREAD> <text>  (a reply to the owner'"'"'s latest message there)' \
    'exec ddolmeng send discord --to "$1" --text "$2" --reply-latest' > "$HOME/.ddolmeng/thread-send.sh"
  chmod +x "$HOME/.ddolmeng/thread-send.sh"
fi
if [ ! -e "$HOME/.ddolmeng/thread-create.sh" ]; then
  printf '%s\n' '#!/bin/bash' '# usage: thread-create.sh <channel-id> <name>  -> prints the new thread id (owner added)' \
    'exec ddolmeng thread discord --channel "$1" --name "$2"' > "$HOME/.ddolmeng/thread-create.sh"
  chmod +x "$HOME/.ddolmeng/thread-create.sh"
fi

# KakaoTalk: lazykatok from the fork, which carries the send fixes.
lk="${LAZYKATOK_SRC:-$HOME/src/lazykatok}"
if command -v cargo >/dev/null; then
  if [ -d "$lk/.git" ]; then echo "lazykatok: using existing checkout $lk"; else git clone --quiet https://github.com/floweredao/lazykatok.git "$lk"; fi
  (cd "$lk" && cargo build --release --quiet)
  mkdir -p "$HOME/.local/bin"
  if [ ! -e "$HOME/.local/bin/lazykatok" ]; then
    printf '%s\n' '#!/usr/bin/env bash' "exec \"$lk/target/release/lazykatok\" \"\$@\"" > "$HOME/.local/bin/lazykatok"
    chmod +x "$HOME/.local/bin/lazykatok"
  fi
else
  echo "KakaoTalk skipped: install cargo (https://rustup.rs) and run this again" >&2
fi

# macOS: herdr server under launchd (starts at login, restarted after a crash). Loaded only when no
# server runs yet; moving a running setup over restarts every pane, see references/herdr-launchagent.md.
plist="$HOME/Library/LaunchAgents/dev.herdr.server.plist"
if [ "$(uname)" = Darwin ] && command -v herdr >/dev/null && [ ! -e "$plist" ]; then
  mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs/herdr"
  sed -e "s|__HOME__|$HOME|g" -e "s|__USER__|$(id -un)|g" -e "s|__HERDR__|$(command -v herdr)|g" \
    "$src/skills/ddolmeng-mode/assets/herdr.server.plist.template" > "$plist"
  plutil -lint "$plist" >/dev/null
  if herdr status server 2>/dev/null | grep -qi 'not running'; then
    launchctl bootstrap "gui/$(id -u)" "$plist" && echo "herdr server: started by launchd"
  else
    plutil -insert Disabled -bool true "$plist"
    echo "herdr server already running: LaunchAgent written but not loaded; switch with references/herdr-launchagent.md"
  fi
fi

echo "Installed. Skill: $skills/ddolmeng-mode  CLI: ddolmeng  Config: ~/.ddolmeng/config.json"
echo "Next: edit ~/.ddolmeng/config.json (leadPane, laneWorkspace, defaultCwd), then tell your agent: Ddolmeng mode"
