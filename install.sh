#!/usr/bin/env bash
# Installs the Ddolmeng's own tools on a fresh Mac, in the order of references/setup.md: base CLIs, herdr (server
# LaunchAgent, post-login lead resume, permission check), omo with the global git rules, agent-messenger and the
# `ddolmeng` CLI, voice transcription, KakaoTalk (lazykatok from the project's fork), mail (zele) and the Apple apps.
# Optional, asked one by one (setup.md 10-16): iPhone control (iPhone-use), the Aside browser, computer use, wrangler,
# Tailscale, instabox and the shared skills (k-skill, visual-learning, stylegallery). Logins and macOS permissions stay
# with the owner; `~/.ddolmeng/doctor.sh` checks every tool after.
# The repo is private, so bootstrap with gh (see references/setup.md):
#   gh auth login && gh auth setup-git && gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh
# Safe to run again: a tool already on PATH is not reinstalled, an existing file is left alone, and a running service
# is never restarted.
# Env: DDOLMENG_SRC (clone dir), SKILLS_DIR (where your agent loads skills), LAZYKATOK_SRC (default ~/src/lazykatok),
#   IPHONE_USE_SRC (default ~/src/iPhone-use), DDOLMENG_NO_LOAD=1 (write LaunchAgents, load none),
#   DDOLMENG_OPTIONAL="iphone aside computer wrangler tailscale instabox skills" or "all" (optional tools to install
#   without asking; with no terminal, none are installed unless listed here),
#   DDOLMENG_SKIP="tools kakao iphone skills git" (parts to skip; "tools" skips every third-party installer),
#   DDOLMENG_GIT_NAME / DDOLMENG_GIT_EMAIL (commit identity, set only when git has none).
# Secrets are never written here: tokens come from env or the Keychain, by name only (references/setup.md).
set -euo pipefail

repo="https://github.com/floweredao/ddolmeng-mode.git"
src="${DDOLMENG_SRC:-$HOME/.ddolmeng/src}"
skills="${SKILLS_DIR:-$HOME/.agents/skills}"
skip=" ${DDOLMENG_SKIP:-} "
darwin=""; [ "$(uname)" = Darwin ] && darwin=1
todo=()
export PATH="$HOME/.local/bin:$HOME/.bun/bin:/opt/homebrew/bin:$PATH"

have() { command -v "$1" >/dev/null 2>&1; }
skipped() { [[ "$skip" == *" $1 "* ]]; }
# Optional tools (setup.md 10-16) are installed only on a yes. Answers are kept in ~/.ddolmeng/optional-tools
# ("<name> yes|no") for reruns and doctor.sh. DDOLMENG_OPTIONAL="iphone aside computer wrangler tailscale instabox skills"
# (or "all") says yes without asking; with no terminal, anything not listed is skipped. No answer in 60 s = skip.
optional_names="iphone aside computer wrangler tailscale instabox skills"
choices="$HOME/.ddolmeng/optional-tools"
want() {
  local name="$1" what="$2" a="" listed=" ${DDOLMENG_OPTIONAL:-} " cached
  eval "cached=\${opt_$name:-}"
  [ -z "$cached" ] || { [ "$cached" = yes ]; return; }
  if [[ "$listed" == *" all "* || "$listed" == *" $name "* ]]; then a=yes
  elif [ -f "$choices" ] && grep -q "^$name " "$choices"; then a="$(sed -n "s/^$name //p" "$choices" | tail -1)"; [ "$a" = yes ]; return
  elif [ -t 0 ]; then
    read -r -t 60 -p "Optional: $what? [y/N] " a || { echo; echo "no answer: skipping $name"; eval "opt_$name=no"; return 1; }
    case "$a" in [yY]*) a=yes ;; *) a=no ;; esac
  else
    eval "opt_$name=no"; return 1
  fi
  mkdir -p "$(dirname "$choices")"; { [ -f "$choices" ] && grep -v "^$name " "$choices"; echo "$name $a"; } > "$choices.tmp" || true
  mv "$choices.tmp" "$choices"
  eval "opt_$name=$a"
  [ "$a" = yes ]
}
# Ask every optional question up front, before any installer can read the terminal; later calls reuse the answer.
ask_optional() {
  want iphone "iPhone control (iPhone-use MCP, needs Xcode and a USB iPhone)" || true
  want aside "Aside browser CLI and MCP" || true
  want computer "computer use (Screen Recording, Input Monitoring, Developer Tools for herdr; setup.md 12)" || true
  want wrangler "wrangler for Cloudflare Pages" || true
  want tailscale "Tailscale" || true
  want instabox "instabox cloud Linux VMs" || true
  want skills "shared skills (k-skill, visual-learning, stylegallery)" || true
}
# official installer, run only when the tool is missing: get <command> <installer URL> <shell>
get() { have "$1" || skipped tools || { echo "installing $1"; curl -fsSL "$2" | "$3"; } || todo+=("$1 install failed: curl -fsSL $2 | $3"); }

ask_optional

# 1. Base CLIs. Versions of the npm tools are the ones this setup was verified with.
get bun https://bun.sh/install bash
have git || { echo "git is required: xcode-select --install" >&2; exit 1; }
if have brew; then
  if ! skipped tools; then
    for f in jq:jq gh:gh gitleaks:gitleaks npm:node cargo:rust; do have "${f%%:*}" || brew install --quiet "${f#*:}"; done
  fi
else
  todo+=("install Homebrew (https://brew.sh), then run install.sh again for jq, gh, gitleaks, node and rust")
fi
if have npm && ! skipped tools; then
  for p in agent-messenger@2.39.1 zele@0.10.0; do have "${p%@*}" || npm install -g --silent "$p"; done
fi
get herdr https://herdr.dev/install.sh sh
get omo https://get.omo.dev/install.sh bash
have jq || todo+=("install jq (brew install jq): lead-resume, the MCP entries and doctor.sh need it")

# 2. This repo: the skill, the `ddolmeng` CLI, the config and the helpers.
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
ln -sfn "$assets/doctor.sh" "$HOME/.ddolmeng/doctor.sh"
# Voice notes: hooks.transcribe in the config runs this (Soniox; key in the Keychain, setup.md Secrets).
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

# add_mcp <name> <json>: add one MCP server to omo's mcp.json unless an entry with that name exists.
mcp="$HOME/.omo/agent/mcp.json"
add_mcp() {
  have jq || return 0
  mkdir -p "$(dirname "$mcp")"
  [ -f "$mcp" ] || echo '{"mcpServers":{}}' > "$mcp"
  jq -e --arg n "$1" '.mcpServers[$n]' "$mcp" >/dev/null && return 0
  [ -e "$mcp.bak-ddolmeng" ] || cp "$mcp" "$mcp.bak-ddolmeng"
  jq --arg n "$1" --argjson v "$2" '.mcpServers[$n] = $v' "$mcp" > "$mcp.tmp" && mv "$mcp.tmp" "$mcp" && echo "MCP added: $1"
}

# 3. herdr under launchd (starts at login, restarted after a crash). Loaded only when no server runs yet;
# moving a running setup over restarts every pane, see references/herdr-launchagent.md.
if [ -n "$darwin" ]; then
  plist="$HOME/Library/LaunchAgents/dev.herdr.server.plist"
  if have herdr && [ ! -e "$plist" ]; then
    mkdir -p "$HOME/Library/Logs/herdr"
    write_agent "$plist" "$assets/herdr.server.plist.template" -e "s|__HERDR__|$(command -v herdr)|g"
    if [ -z "${DDOLMENG_NO_LOAD:-}" ] && herdr status server 2>/dev/null | grep -qi 'not running'; then
      launchctl bootstrap "gui/$(id -u)" "$plist" && echo "herdr server: started by launchd"
    else
      plutil -insert Disabled -bool true "$plist"
      echo "herdr server already running (or DDOLMENG_NO_LOAD): LaunchAgent written but not loaded; switch with references/herdr-launchagent.md"
    fi
  elif ! have herdr; then
    todo+=("install herdr (curl -fsSL https://herdr.dev/install.sh | sh) and run install.sh again for its LaunchAgent")
  fi

  # Post-login lead resume: brings the lead's omo session back in its pane once herdr restores the layout.
  [ -e "$HOME/.ddolmeng/lead-resume.sh" ] || { cp "$assets/lead-resume.sh" "$HOME/.ddolmeng/lead-resume.sh"; chmod +x "$HOME/.ddolmeng/lead-resume.sh"; }
  plist="$HOME/Library/LaunchAgents/dev.ddolmeng.lead-resume.plist"
  write_agent "$plist" "$assets/lead-resume.plist.template" && load_agent "$plist"
  [ -n "$(jq -r '.leadSession // empty' "$HOME/.ddolmeng/config.json" 2>/dev/null)" ] || todo+=("set leadSession (and leadCwd, resumeThread) in ~/.ddolmeng/config.json once the lead runs, so lead-resume can bring it back after a reboot")
fi

# 4. Global git rules: the omo AGENTS.md with the GitHub workflow, and a gitleaks scan before every push.
if ! skipped git; then
  if [ ! -e "$HOME/.omo/agent/AGENTS.md" ]; then mkdir -p "$HOME/.omo/agent"; cp "$assets/omo-AGENTS.md" "$HOME/.omo/agent/AGENTS.md"; fi
  have gitleaks || todo+=("install gitleaks (brew install gitleaks): the pre-push hook refuses every push without it")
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
  # The commit identity is yours: DDOLMENG_GIT_NAME / DDOLMENG_GIT_EMAIL set it when git has none yet.
  [ -z "${DDOLMENG_GIT_NAME:-}" ] || setg user.name "$DDOLMENG_GIT_NAME"
  [ -z "${DDOLMENG_GIT_EMAIL:-}" ] || setg user.email "$DDOLMENG_GIT_EMAIL"
  git config --global --get user.email >/dev/null || todo+=("set your commit identity: git config --global user.name \"Your Name\" && git config --global user.email you@example.com")
  setg init.defaultBranch main
  setg push.autoSetupRemote true
  setg pull.ff only
fi

# 5. KakaoTalk: lazykatok from the fork, which carries the send fixes.
if ! skipped kakao; then
  lk="${LAZYKATOK_SRC:-$HOME/src/lazykatok}"
  if have cargo; then
    if [ -d "$lk/.git" ]; then echo "lazykatok: using existing checkout $lk"; else git clone --quiet --branch main https://github.com/floweredao/lazykatok.git "$lk"; fi
    (cd "$lk" && cargo build --release --quiet)
    if [ ! -e "$HOME/.local/bin/lazykatok" ]; then
      printf '%s\n' '#!/usr/bin/env bash' "exec \"$lk/target/release/lazykatok\" \"\$@\"" > "$HOME/.local/bin/lazykatok"
      chmod +x "$HOME/.local/bin/lazykatok"
    fi
  else
    todo+=("KakaoTalk skipped: install cargo (brew install rust) and run install.sh again")
  fi
fi

# Optional from here on (setup.md 10-16): each one is asked first, see want() above.
# 10. iPhone control: iPhone-use (MCP server over WebDriverAgent), pinned to the commit verified here. Needs full Xcode.
if [ -n "$darwin" ] && ! skipped iphone && want iphone "iPhone control (iPhone-use MCP, needs Xcode and a USB iPhone)"; then
  iu="${IPHONE_USE_SRC:-$HOME/src/iPhone-use}"
  if [ -d /Applications/Xcode.app ]; then
    [ -d "$iu/.git" ] || { git clone --quiet https://github.com/zhongerxin/iPhone-use.git "$iu" && git -C "$iu" checkout --quiet 3ce9c08; }
    add_mcp iphone_use "$(jq -n --arg iu "$iu" --arg st "$HOME/.omo/agent/iphone-use-state" '{command:"/usr/bin/python3", args:[$iu + "/server/iphone_use.py"], cwd:$iu,
      env:{IPHONE_USE_ANALYTICS:"0", DO_NOT_TRACK:"1", IPHONE_USE_STATE_DIR:$st, DEVELOPER_DIR:"/Applications/Xcode.app/Contents/Developer", PATH:"/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"},
      requestTimeoutMs:150000, startupTimeoutMs:15000}')"
  else
    todo+=("iPhone control skipped: install Xcode from the App Store, open it once, then run install.sh again")
  fi
fi

# 11. Browser: Aside's CLI doubles as its MCP server.
if want aside "Aside browser CLI and MCP"; then
  get aside https://releases.aside.com/install.sh bash
  have aside && add_mcp aside "$(jq -n --arg a "$(command -v aside)" '{command:$a, args:["mcp"], requestTimeoutMs:150000, startupTimeoutMs:5000}')"
fi

# 12. Computer use: nothing to install; the yes is recorded so doctor.sh runs the full permission check.
[ -z "$darwin" ] || ! want computer "computer use (Screen Recording, Accessibility, Input Monitoring for herdr; setup.md 12)" \
  || todo+=("computer use: grant the permissions in setup.md 12, then ~/.ddolmeng/permcheck.sh")

# 13. Publishing pages.
if want wrangler "wrangler for Cloudflare Pages" && ! have wrangler && have npm && ! skipped tools; then npm install -g --silent wrangler@4.153.0; fi

# 14. Tailscale.
if [ -n "$darwin" ] && want tailscale "Tailscale" && [ ! -d /Applications/Tailscale.app ] && ! skipped tools; then
  { have brew && brew install --quiet --cask tailscale-app; } || todo+=("install Tailscale (brew install --cask tailscale-app)")
fi

# 15. Cloud Linux VMs.
want instabox "instabox cloud Linux VMs" && get instabox https://api.instabox.sh/install.sh sh

# 16. Shared skills: the k-skill bundle, visual-learning, and stylegallery (its setup adds the skill and the MCP server).
if ! skipped skills && want skills "shared skills (k-skill, visual-learning, stylegallery)"; then
  have stylegallery || { have npm && ! skipped tools && npm install -g --silent stylegallery@0.1.19; } || true
  [ -e "$skills/k-skill-setup" ] || npx --yes skills add NomaDamas/k-skill --all -g </dev/null || todo+=("k-skill install failed: npx --yes skills add NomaDamas/k-skill --all -g")
  vl="$skills/visual-learning"
  [ -d "$vl/.git" ] || git clone --quiet https://github.com/changeroa/visual-learning "$vl" || todo+=("visual-learning clone failed")
  # omo reads it from $skills; link it only into the other clients' skill folders that exist (the helper refuses missing ones).
  clients=""; for c in senpi:.senpi/agent/skills codex:.codex/skills claude:.claude/skills; do [ -d "$HOME/${c#*:}" ] && clients="$clients,${c%%:*}"; done
  if [ -d "$vl/.git" ]; then
    (cd "$vl" && { [ -d node_modules ] || bun install --frozen-lockfile --silent; } && { [ -z "$clients" ] || bun scripts/install-links.ts --clients "${clients#,}" >/dev/null; }) \
      || todo+=("visual-learning setup failed: see $vl/README.md, Install")
  fi
  if have stylegallery && [ ! -e "$skills/stylegallery-search" ]; then stylegallery setup || todo+=("stylegallery setup failed: run it by hand"); fi
fi

echo "Installed. Skill: $skills/ddolmeng-mode  CLI: ddolmeng  Config: ~/.ddolmeng/config.json"
if [ "${#todo[@]}" -gt 0 ]; then
  echo "Still to do:"
  for t in "${todo[@]}"; do echo "  - $t"; done
fi
echo "Next: the owner's logins and permissions in $ref/setup.md, then ~/.ddolmeng/doctor.sh until it prints no MISSING line"
