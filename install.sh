#!/usr/bin/env bash
# Installs everything a fresh Mac needs to run the Ddolmeng: the ddolmeng-mode skill and `ddolmeng` CLI, the thread
# helpers, KakaoTalk (lazykatok from the floweredao fork), the herdr server LaunchAgent, the post-login lead resume,
# the permission re-check, the global git rules (omo AGENTS.md + gitleaks pre-push hook), the briefing jobs and collie.
# The repo is private, so bootstrap with gh (see references/setup.md):
#   gh auth login && gh auth setup-git && gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh
# Safe to run again: every file that already exists is left alone, and a running service is never restarted.
# Needs: git, bun 1.3+, jq. Optional: cargo (KakaoTalk), swiftc (permission probe), brew (gitleaks), tailscale (collie).
# Env: DDOLMENG_SRC (clone dir), SKILLS_DIR (where your agent loads skills), LAZYKATOK_SRC (default ~/src/lazykatok),
#   FLOWEREDAO_DIR (dashboard checkout for the briefing build), DDOLMENG_NO_LOAD=1 (write LaunchAgents, load none),
#   DDOLMENG_SKIP="kakao briefing collie git" (parts to skip).
# Secrets are never written here: tokens come from env or the Keychain, by name only (references/setup.md).
set -euo pipefail

repo="https://github.com/floweredao/ddolmeng-mode.git"
src="${DDOLMENG_SRC:-$HOME/.ddolmeng/src}"
skills="${SKILLS_DIR:-$HOME/.agents/skills}"
skip=" ${DDOLMENG_SKIP:-} "
darwin=""; [ "$(uname)" = Darwin ] && darwin=1
todo=()

command -v bun >/dev/null || { echo "bun is required: https://bun.sh" >&2; exit 1; }
command -v git >/dev/null || { echo "git is required" >&2; exit 1; }
command -v jq >/dev/null || todo+=("install jq (brew install jq): lead-resume and the briefing need it")

if [ -d "$src/.git" ]; then git -C "$src" pull --ff-only --quiet || todo+=("$src did not fast-forward; pull it by hand"); else git clone --quiet --depth 1 "$repo" "$src"; fi
skill="$src/skills/ddolmeng-mode"
assets="$skill/assets"
ref="$skill/references"

mkdir -p "$skills"
if [ -e "$skills/ddolmeng-mode" ] && [ ! -L "$skills/ddolmeng-mode" ]; then
  echo "$skills/ddolmeng-mode exists and is not a link; leaving it alone" >&2
else
  ln -sfn "$skill" "$skills/ddolmeng-mode"
fi

(cd "$skill/scripts" && bun install --silent && bun link --silent)

mkdir -p "$HOME/.ddolmeng/state" "$HOME/.local/bin"
# hooks are argv with no shell, so ~ is spelled out here.
[ -f "$HOME/.ddolmeng/config.json" ] || sed "s|\"~/.ddolmeng/|\"$HOME/.ddolmeng/|g" "$ref/config.example.json" > "$HOME/.ddolmeng/config.json"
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
ln -sfn "$assets/permcheck.sh" "$HOME/.ddolmeng/permcheck.sh"
[ -e "$HOME/.ddolmeng/soniox-stt.ts" ] || cp "$assets/soniox-stt.ts" "$HOME/.ddolmeng/soniox-stt.ts"

# write_agent <plist> <template> [sed args...]: write a LaunchAgent once. load_agent loads it unless it is loaded
# already or DDOLMENG_NO_LOAD is set.
write_agent() {
  local plist="$1" tpl="$2"; shift 2
  [ -e "$plist" ] && return 1
  mkdir -p "$HOME/Library/LaunchAgents"
  sed -e "s|__HOME__|$HOME|g" -e "s|__USER__|$(id -un)|g" "$@" "$tpl" > "$plist"
  plutil -lint "$plist" >/dev/null
}
load_agent() {
  local plist="$1" label; label="$(basename "$plist" .plist)"
  [ -n "${DDOLMENG_NO_LOAD:-}" ] && { echo "written, not loaded (DDOLMENG_NO_LOAD): $label"; return 0; }
  launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1 && return 0
  launchctl bootstrap "gui/$(id -u)" "$plist" && echo "loaded: $label"
}

# KakaoTalk: lazykatok from the fork, which carries the send fixes.
if [[ "$skip" != *" kakao "* ]]; then
  lk="${LAZYKATOK_SRC:-$HOME/src/lazykatok}"
  if command -v cargo >/dev/null; then
    if [ -d "$lk/.git" ]; then echo "lazykatok: using existing checkout $lk"; else git clone --quiet --branch main https://github.com/floweredao/lazykatok.git "$lk"; fi
    (cd "$lk" && cargo build --release --quiet)
    if [ ! -e "$HOME/.local/bin/lazykatok" ]; then
      printf '%s\n' '#!/usr/bin/env bash' "exec \"$lk/target/release/lazykatok\" \"\$@\"" > "$HOME/.local/bin/lazykatok"
      chmod +x "$HOME/.local/bin/lazykatok"
    fi
  else
    todo+=("KakaoTalk skipped: install cargo (https://rustup.rs) and run install.sh again")
  fi
fi

if [ -n "$darwin" ]; then
  # herdr server under launchd (starts at login, restarted after a crash). Loaded only when no server runs yet;
  # moving a running setup over restarts every pane, see references/herdr-launchagent.md.
  plist="$HOME/Library/LaunchAgents/dev.herdr.server.plist"
  if command -v herdr >/dev/null && [ ! -e "$plist" ]; then
    mkdir -p "$HOME/Library/Logs/herdr"
    write_agent "$plist" "$assets/herdr.server.plist.template" -e "s|__HERDR__|$(command -v herdr)|g"
    if [ -z "${DDOLMENG_NO_LOAD:-}" ] && herdr status server 2>/dev/null | grep -qi 'not running'; then
      launchctl bootstrap "gui/$(id -u)" "$plist" && echo "herdr server: started by launchd"
    else
      plutil -insert Disabled -bool true "$plist"
      echo "herdr server already running (or DDOLMENG_NO_LOAD): LaunchAgent written but not loaded; switch with references/herdr-launchagent.md"
    fi
  elif ! command -v herdr >/dev/null; then
    todo+=("install herdr (curl -fsSL https://herdr.dev/install.sh | sh) and run install.sh again for its LaunchAgent")
  fi

  # Post-login lead resume: brings the lead's omo session back in its pane once herdr restores the layout.
  [ -e "$HOME/.ddolmeng/lead-resume.sh" ] || { cp "$assets/lead-resume.sh" "$HOME/.ddolmeng/lead-resume.sh"; chmod +x "$HOME/.ddolmeng/lead-resume.sh"; }
  plist="$HOME/Library/LaunchAgents/dev.ddolmeng.lead-resume.plist"
  write_agent "$plist" "$assets/lead-resume.plist.template" && load_agent "$plist"
  [ -n "$(jq -r '.leadSession // empty' "$HOME/.ddolmeng/config.json" 2>/dev/null)" ] || todo+=("set leadSession (and leadCwd, resumeThread) in ~/.ddolmeng/config.json once the lead runs, so lead-resume can bring it back after a reboot")

  # Briefing: four scheduled slots that prepare 30 minutes early and post at the slot time (ddolmeng wait-until rule).
  if [[ "$skip" != *" briefing "* ]]; then
    bdir="$HOME/.local/share/ddolmeng-briefing"
    if [ ! -e "$bdir/briefing.sh" ]; then
      mkdir -p "$bdir/logs" "$bdir/prompts"
      cp "$assets/briefing/briefing.sh" "$assets/briefing/build.sh" "$assets/briefing/validate.ts" "$bdir/"
      cp "$assets/briefing/prompts/"*.md "$bdir/prompts/"
      chmod +x "$bdir/briefing.sh" "$bdir/build.sh"
    fi
    dash="${FLOWEREDAO_DIR:-$HOME/Documents/Projects/floweredao-dashboard}"
    if [ ! -e "$bdir/bin/agent.js" ] && [ -d "$dash" ]; then (cd "$bdir" && ./build.sh) || todo+=("briefing build failed: run $bdir/build.sh"); fi
    for s in morning:7:30 ai-morning:7:40 evening:18:30 ai-evening:18:40; do
      IFS=: read -r slot hour minute <<<"$s"
      plist="$HOME/Library/LaunchAgents/local.ddolmeng-briefing-$slot.plist"
      write_agent "$plist" "$assets/briefing/briefing.plist.template" -e "s|__SLOT__|$slot|g" -e "s|__HOUR__|$hour|g" -e "s|__MINUTE__|$minute|g" || true
      if [ -e "$bdir/bin/agent.js" ]; then load_agent "$plist"; fi
    done
    [ -e "$bdir/bin/agent.js" ] || todo+=("briefing not loaded: clone floweredao/floweredao-dashboard to $dash, run $bdir/build.sh, then run install.sh again")
  fi

  # collie: herdr remote bridge reached over Tailscale. Only wired when collie itself is installed.
  if [[ "$skip" != *" collie "* ]] && [ -x "$HOME/.local/share/collie/current/bin/collie" ]; then
    plist="$HOME/Library/LaunchAgents/herdr.collie.plist"
    hosts="${DDOLMENG_TAILSCALE_HOSTS:-}"
    if [ -z "$hosts" ] && command -v tailscale >/dev/null; then
      hosts="$(tailscale status --json 2>/dev/null | jq -r '[(.Self.DNSName | rtrimstr(".")), (.Self.TailscaleIPs[0]), ("[" + .Self.TailscaleIPs[1] + "]")] | join(",")' 2>/dev/null || true)"
    fi
    if [ -n "$hosts" ]; then
      mkdir -p "$HOME/.config/collie"
      write_agent "$plist" "$assets/collie.plist.template" -e "s|__TAILSCALE_HOSTS__|$hosts|g" && load_agent "$plist"
    else
      todo+=("collie not wired: log in to Tailscale (or set DDOLMENG_TAILSCALE_HOSTS) and run install.sh again")
    fi
  fi
fi

# Global git rules: the omo AGENTS.md with the GitHub workflow, and a gitleaks scan before every push.
if [[ "$skip" != *" git "* ]]; then
  if [ ! -e "$HOME/.omo/agent/AGENTS.md" ]; then mkdir -p "$HOME/.omo/agent"; cp "$assets/omo-AGENTS.md" "$HOME/.omo/agent/AGENTS.md"; fi
  command -v gitleaks >/dev/null || { command -v brew >/dev/null && brew install --quiet gitleaks; } || todo+=("install gitleaks (brew install gitleaks): the pre-push hook refuses every push without it")
  hooks="$HOME/.config/git/hooks"
  mkdir -p "$hooks"
  for h in pre-push _chain; do [ -e "$hooks/$h" ] || { cp "$assets/git-hooks/$h" "$hooks/$h"; chmod +x "$hooks/$h"; }; done
  for h in applypatch-msg commit-msg post-applypatch post-checkout post-commit post-merge post-receive post-rewrite post-update \
    pre-applypatch pre-auto-gc pre-commit pre-merge-commit pre-rebase pre-receive prepare-commit-msg proc-receive push-to-checkout \
    sendemail-validate update; do
    [ -e "$hooks/$h" ] || ln -s _chain "$hooks/$h"
  done
  setg() { git config --global --get "$1" >/dev/null || git config --global "$1" "$2"; }
  setg core.hooksPath "$hooks"
  setg user.name "Peter Kim"
  setg user.email "50175475+floweredao@users.noreply.github.com"
  setg init.defaultBranch main
  setg push.autoSetupRemote true
  setg pull.ff only
fi

echo "Installed. Skill: $skills/ddolmeng-mode  CLI: ddolmeng  Config: ~/.ddolmeng/config.json"
if [ "${#todo[@]}" -gt 0 ]; then
  echo "Still to do:"
  for t in "${todo[@]}"; do echo "  - $t"; done
fi
echo "Next: follow $ref/setup.md from the top (config, secrets by name, permissions, monitors), then tell your agent: Ddolmeng mode"
