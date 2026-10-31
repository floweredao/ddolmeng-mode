#!/bin/bash
# Checks every tool the Ddolmeng uses, in the order of references/setup.md, and prints one "ok|MISSING <tool>: <detail>"
# line each; exit 1 if anything is missing. Read-only: it never prints a secret, starts no second Discord gateway and
# changes no state. macOS privacy permissions are checked separately by permcheck.sh (doctor.sh --perms runs it too).
set -u
export PATH="$HOME/.local/bin:$HOME/.bun/bin:/opt/homebrew/bin:$PATH"
config="${DDOLMENG_CONFIG:-$HOME/.ddolmeng/config.json}"
mcp="$HOME/.omo/agent/mcp.json"
missing=0
ok() { echo "ok      $1"; }
no() { echo "MISSING $1"; missing=1; }
have() { command -v "$1" >/dev/null 2>&1; }
# t <seconds> <cmd...>: run with a deadline, so an app waiting on a consent prompt cannot hang the check.
t() { perl -e 'alarm shift; exec @ARGV' "$@"; }
cfg() { jq -r "$1 // empty" "$config" 2>/dev/null; }
key() { security find-generic-password -s "$1" ${2:+-a "$2"} >/dev/null 2>&1; }
mcp_has() { jq -e --arg n "$1" '.mcpServers[$n]' "$mcp" >/dev/null 2>&1; }
check() { local name="$1" fix="$2"; shift 2; if "$@" >/dev/null 2>&1; then ok "$name"; else no "$name: $fix"; fi; }

for c in bun git jq gh npm; do check "$c" "install it (setup.md 1)" have "$c"; done

# herdr, its LaunchAgent and the post-login lead resume
if have herdr && herdr status server 2>/dev/null | grep -qi 'status: running'; then ok "herdr server ($(herdr --version 2>/dev/null))"; else no "herdr: install it and start the server (setup.md 2)"; fi
if launchctl print "gui/$(id -u)/dev.herdr.server" >/dev/null 2>&1; then ok "herdr LaunchAgent dev.herdr.server"; else no "herdr LaunchAgent: not loaded (references/herdr-launchagent.md)"; fi
check "lead resume LaunchAgent" "run install.sh" test -e "$HOME/Library/LaunchAgents/dev.ddolmeng.lead-resume.plist"
if [ -n "$(cfg .leadSession)" ]; then ok "lead resume: leadSession set"; else no "lead resume: set leadSession, leadCwd, resumeThread in $config"; fi

# omo and the global git rules
check "omo ($(omo --version 2>/dev/null | head -1))" "curl -fsSL https://get.omo.dev/install.sh | bash" have omo
check "omo global AGENTS.md" "run install.sh" test -s "$HOME/.omo/agent/AGENTS.md"
check "gh login" "gh auth login && gh auth setup-git" gh auth status
check "gitleaks" "brew install gitleaks" have gitleaks
if [ "$(git config --global core.hooksPath)" = "$HOME/.config/git/hooks" ] && [ -x "$HOME/.config/git/hooks/pre-push" ]; then ok "gitleaks pre-push hook"; else no "gitleaks pre-push hook: run install.sh"; fi

# Messenger: the bot through agent-messenger, and the ddolmeng CLI
if agent-messenger discordbot whoami 2>/dev/null | grep -q '"bot":true'; then ok "Discord bot (agent-messenger discordbot whoami)"; else no "Discord bot: agent-messenger discordbot auth (setup.md 4)"; fi
if [ -n "$(cfg .discord.ownerId)" ] && [ -n "$(cfg .discord.guildId)" ]; then ok "config discord block"; else no "config discord block: fill ownerId, guildId, dmChannelId"; fi
check "ddolmeng CLI" "run install.sh (bun link)" have ddolmeng
if have ddolmeng; then
  ddolmeng can-launch >/dev/null 2>&1; rc=$?
  if [ "$rc" = 0 ] || [ "$rc" = 4 ]; then ok "ddolmeng can-launch (exit $rc)"; else no "ddolmeng can-launch: exit $rc"; fi
  check "ddolmeng sync" "check leadPane and workspaces in $config" ddolmeng sync
fi
if [ -n "$(cfg .leadPane)" ] && [[ "$(cfg .leadPane)" != *"<"* ]]; then ok "config leadPane"; else no "config leadPane: herdr pane current, from the lead's pane"; fi

# Monitor wake budget: the lead's inbound monitors registered with wakes_per_hour 360
sess="$(cfg .leadSession)"
if [ -n "$sess" ]; then
  f="$(ls "${HOME}"/.omo/agent/sessions/*/extensions/terminal/"$sess".json 2>/dev/null | head -1)"
  n="$( [ -n "$f" ] && jq '[.monitors[]? | select((.wakesPerHour // 0) >= 360)] | length' "$f" 2>/dev/null || echo 0)"
  if [ "${n:-0}" -ge 2 ]; then ok "monitor wake budget: $n monitors at 360/h"; else no "monitor wake budget: register Discord and KakaoTalk inbound with wakes_per_hour 360 (setup.md 5)"; fi
else
  no "monitor wake budget: unknown until leadSession is set"
fi

# Voice notes
sx_s="${SONIOX_KEYCHAIN_SERVICE:-soniox-api-key}"; sx_a="${SONIOX_KEYCHAIN_ACCOUNT:-ddolmeng}"
if [ -n "${SONIOX_API_KEY:-}" ]; then ok "Soniox key (SONIOX_API_KEY)"; elif key "$sx_s" "$sx_a"; then ok "Soniox key (Keychain $sx_s / $sx_a)"; else no "Soniox key: SONIOX_API_KEY, or Keychain service $sx_s, account $sx_a"; fi
if [ -n "$(cfg '.hooks.transcribe[0]')" ] && [ -e "$HOME/.ddolmeng/soniox-stt.ts" ]; then ok "hooks.transcribe"; else no "hooks.transcribe: set it in $config (config.example.json)"; fi

# KakaoTalk
check "lazykatok" "install.sh with cargo (setup.md 7)" have lazykatok
check "KakaoTalk app" "install KakaoTalk from the App Store and log in" test -d /Applications/KakaoTalk.app
kf="$HOME/.ddolmeng/kakao-filter.config.json"
jv_s="$(jq -r '.keychain_service // "jev-api-key"' "$kf" 2>/dev/null || echo jev-api-key)"; jv_a="$(jq -r '.keychain_account // "ddolmeng"' "$kf" 2>/dev/null || echo ddolmeng)"
if [ -n "${DDOLMENG_JEV_API_KEY:-}" ]; then ok "Jev key (DDOLMENG_JEV_API_KEY)"; elif key "$jv_s" "$jv_a"; then ok "Jev key (Keychain $jv_s / $jv_a)"; else no "Jev key: DDOLMENG_JEV_API_KEY, or Keychain service $jv_s, account $jv_a (keychain_service / keychain_account in $kf)"; fi
check "kakao-filter config" "run install.sh" test -s "$HOME/.ddolmeng/kakao-filter.config.json"

# Mail
if have zele; then
  n="$(t 20 zele whoami 2>/dev/null | grep -c 'status: Authenticated')"
  if [ "${n:-0}" -gt 0 ]; then ok "zele: $n account(s) signed in"; else no "zele: no account signed in: zele login (setup.md 8)"; fi
else
  no "zele: npm install -g zele@0.10.0"
fi

# Apple apps (Reminders, Calendar, Notes, Contacts) and apple-watch
for a in Reminders Calendar Notes Contacts; do
  case "$a" in Reminders) q='count lists' ;; Calendar) q='count calendars' ;; Notes) q='count notes' ;; Contacts) q='count people' ;; esac
  if t 10 osascript -e "tell application \"$a\" to $q" >/dev/null 2>&1; then ok "Apple $a"; else no "Apple $a: allow Automation for herdr (permcheck.sh --request)"; fi
done
check "apple-watch Notes read (Full Disk Access)" "Full Disk Access for herdr" test -r "$HOME/Library/Group Containers/group.com.apple.notes/NoteStore.sqlite"

# Optional tools (setup.md 10-16): checked only when the owner said yes in install.sh (~/.ddolmeng/optional-tools).
choices="$HOME/.ddolmeng/optional-tools"
opt() { if grep -q "^$1 yes$" "$choices" 2>/dev/null; then return 0; fi; echo "skipped $2 (optional, not chosen)"; return 1; }

# iPhone control
if opt iphone "iPhone control"; then
iu="${IPHONE_USE_SRC:-$HOME/src/iPhone-use}"
if [ -f "$iu/server/iphone_use.py" ] && mcp_has iphone_use; then ok "iPhone-use MCP"; else no "iPhone-use: run install.sh with Xcode installed"; fi
prof="$(ls -t "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles/"*.mobileprovision 2>/dev/null | head -1)"
if [ -n "$prof" ]; then
  exp="$(security cms -D -i "$prof" 2>/dev/null | plutil -extract ExpirationDate raw - 2>/dev/null)"
  if [ -n "$exp" ] && [ "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \< "$exp" ]; then ok "WDA signing valid until $exp"; else no "WDA signing expired ($exp): pua_setup build (references/setup.md 10)"; fi
else
  no "WDA signing: no provisioning profile yet (pua_setup build, setup.md 10)"
fi
fi

# Browser
if opt aside "Aside browser"; then
if have aside && t 20 aside account status 2>/dev/null | grep -q 'signed in'; then ok "Aside signed in"; else no "Aside: aside login (setup.md 11)"; fi
check "Aside MCP" "run install.sh" mcp_has aside
fi

# Computer use: the full permission check runs with --perms, or always once the owner chose computer use
perms=""; [ "${1:-}" = "--perms" ] && perms=1
opt computer "computer use permissions" && perms=1

# Publishing, Tailscale, cloud VMs
if opt wrangler "wrangler"; then
if have wrangler && key ddolmeng-cloudflare api-token && key ddolmeng-cloudflare account-id; then
  if CLOUDFLARE_API_TOKEN="$(security find-generic-password -s ddolmeng-cloudflare -a api-token -w)" \
     CLOUDFLARE_ACCOUNT_ID="$(security find-generic-password -s ddolmeng-cloudflare -a account-id -w)" t 30 wrangler whoami >/dev/null 2>&1; then
    ok "wrangler (Cloudflare token from Keychain ddolmeng-cloudflare)"
  else no "wrangler: token in Keychain ddolmeng-cloudflare was refused"; fi
else
  no "wrangler: npm install -g wrangler@4.153.0 and Keychain ddolmeng-cloudflare (api-token, account-id)"
fi
fi
if opt tailscale "Tailscale"; then
if have tailscale && t 10 tailscale status --self 2>/dev/null | grep -qv 'Logged out'; then ok "Tailscale ($(tailscale status --self 2>/dev/null | awk 'NR==1{print $2}'))"; else no "Tailscale: open Tailscale.app and log in"; fi
fi
if opt instabox "instabox"; then
if have instabox && t 20 instabox ls >/dev/null 2>&1; then ok "instabox"; else no "instabox: instabox login --provider google --no-browser"; fi
fi

# Shared skills
if opt skills "shared skills"; then
skills="${SKILLS_DIR:-$HOME/.agents/skills}"
check "k-skill bundle" "npx --yes skills add NomaDamas/k-skill --all -g" test -e "$skills/k-skill-setup/SKILL.md"
check "visual-learning skill" "run install.sh" test -e "$skills/visual-learning/SKILL.md"
if [ -e "$skills/stylegallery-search/SKILL.md" ] && mcp_has stylegallery; then ok "stylegallery skill + MCP"; else no "stylegallery: npm install -g stylegallery@0.1.19 && stylegallery setup"; fi
fi

if [ -n "$perms" ]; then "$(dirname "$(readlink "$0" || echo "$0")")/permcheck.sh" || missing=1; else echo "Permissions: run ~/.ddolmeng/permcheck.sh from inside herdr (or doctor.sh --perms)"; fi
exit "$missing"
