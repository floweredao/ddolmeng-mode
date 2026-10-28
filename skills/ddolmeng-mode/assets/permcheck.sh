#!/bin/bash
# Re-check the macOS privacy permissions the Ddolmeng needs, from inside herdr (permissions follow the process
# that launched the agent, which is herdr once its server runs under launchd). Read-only unless --request.
#   permcheck.sh            probe only, prints one "ok|MISSING <what>" line each, exit 1 if anything is missing
#   permcheck.sh --request  also raise the macOS prompts for what is still missing
# Run it again whenever herdr or the agent is started differently (launchd, terminal, new binary path, rebuild).
set -u
here="$(cd "$(dirname "$0")" && pwd)"
probe_src="$here/permprobe"
probe="${PERMPROBE:-$HOME/.ddolmeng/bin/permprobe}"
mode=probe; [ "${1:-}" = "--request" ] && mode=request
missing=0
line() { if [ "$1" = ok ]; then echo "ok      $2"; else echo "MISSING $2"; missing=1; fi; }

if [ ! -x "$probe" ] && command -v swiftc >/dev/null; then
  mkdir -p "$(dirname "$probe")"
  swiftc -O "$probe_src/permprobe.swift" -o "$probe" -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$probe_src/Info.plist" >/dev/null 2>&1 || echo "WARN permprobe build failed (install Xcode command line tools)"
fi
if [ -x "$probe" ]; then
  out="$("$probe" "$mode")"
  get() { printf '%s\n' "$out" | sed -n "s/^$1=//p" | head -1; }
  [ "$(get screen_preflight)" = true ] && line ok "Screen & System Audio Recording" || line no "Screen & System Audio Recording"
  [ "$(get ax_trusted)" = true ] && line ok "Accessibility" || line no "Accessibility"
  [ "$(get post_event_preflight)" = true ] && line ok "Accessibility (post events)" || line no "Accessibility (post events)"
  [ "$(get input_listen)" = granted ] && line ok "Input Monitoring" || line no "Input Monitoring"
  [ "$(get mic)" = authorized ] && line ok "Microphone" || line no "Microphone ($(get mic))"
  [ "$(get camera)" = authorized ] && line ok "Camera" || line no "Camera ($(get camera))"
else
  echo "WARN no permprobe: screen, accessibility, input, microphone and camera not checked"
fi

if sqlite3 -readonly "$HOME/Library/Messages/chat.db" 'select count(*) from message' >/dev/null 2>&1; then line ok "Full Disk Access (Messages chat.db)"; else line no "Full Disk Access (Messages chat.db)"; fi

# Automation: -1743 is a denial; no answer within the timeout (-1712 or killed) is a consent prompt still open.
# Any other reply (even -1708, "does not understand", from apps that are not scriptable) means the event got through.
for app in Reminders Calendar Notes Contacts "System Events" Finder Messages KakaoTalk Ghostty Aside Terminal; do
  case "$app" in
    Reminders) q='count lists' ;;
    Calendar) q='count calendars' ;;
    Notes) q='count notes' ;;
    "System Events") q='count processes' ;;
    *) q='count windows' ;;
  esac
  case "$app" in "System Events"|Finder|Reminders|Calendar|Notes) always=1 ;; *) always=0 ;; esac
  if [ "$mode" = probe ] && [ "$always" = 0 ] && ! pgrep -xq "$app"; then echo "skip    Automation: $app (not running)"; continue; fi
  err="$(mktemp)"
  osascript -e "with timeout of 10 seconds" -e "tell application \"$app\" to $q" -e "end timeout" >/dev/null 2>"$err" &
  pid=$!
  ( sleep 12; kill "$pid" 2>/dev/null ) &
  watcher=$!
  wait "$pid"; rc=$?
  { kill "$watcher"; wait "$watcher"; } 2>/dev/null
  if [ "$rc" = 0 ]; then line ok "Automation: $app"
  elif grep -q -- '-1743' "$err"; then line no "Automation: $app (denied)"
  elif [ "$rc" -gt 128 ] || grep -q -- '-1712' "$err"; then line no "Automation: $app (consent prompt open)"
  else line ok "Automation: $app (answered: $(grep -o -- '-[0-9]\{4\}' "$err" | head -1))"; fi
  rm -f "$err"
done

echo "Developer Tools: check by eye in System Settings > Privacy & Security > Developer Tools (no API reads it)"
exit "$missing"
