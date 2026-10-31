#!/bin/bash
# Resume the lead omo session in its herdr pane after login. Lanes are NOT resumed here; the lead decides.
# Started once per login by ~/Library/LaunchAgents/dev.ddolmeng.lead-resume.plist (install.sh writes it).
#
# Reads from ~/.ddolmeng/config.json: leadPane, leadSession, leadCwd, resumeThread (all optional except leadSession).
# Env overrides (for a test against a throwaway herdr session):
#   HERDR_SOCKET_PATH   herdr server to talk to (default: the herdr default session)
#   LEAD_PANE / LEAD_SESSION / LEAD_CWD / LEAD_CMD / LEAD_MSG / NOTIFY_THREAD ("" = no notifications) / LOG
#   WAIT_SERVER_S / WAIT_PANE_S / WAIT_READY_S  timeouts in seconds
set -u
export PATH="$HOME/.local/bin:$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

CONFIG="${DDOLMENG_CONFIG:-$HOME/.ddolmeng/config.json}"
cfg() { jq -r --arg k "$1" '.[$k] // empty' "$CONFIG" 2>/dev/null; }
PANE="${LEAD_PANE:-$(cfg leadPane)}"
PANE="${PANE:-w1:p1}"
LEAD_SESSION="${LEAD_SESSION:-$(cfg leadSession)}"
LEAD_CWD="${LEAD_CWD:-$(cfg leadCwd)}"
LEAD_CWD="${LEAD_CWD:-$HOME}"
LEAD_CWD="${LEAD_CWD/#\~/$HOME}"
# Quoted, so a directory with a space (~/My Projects/lead) still works in the pane's shell.
CMD="${LEAD_CMD:-cd $(printf '%q' "$LEAD_CWD") && omo --session $(printf '%q' "$LEAD_SESSION")}"
MSG="${LEAD_MSG:-You were resumed automatically after a restart (login). Check that each monitor (ddolmeng watch, dead-panes, guard, freshness, the KakaoTalk filter, apple-watch, inbound discord) runs exactly once and that the Discord gateway is alive; start any that are missing. Whether to resume lanes is your call.}"
THREAD="${NOTIFY_THREAD-$(cfg resumeThread)}"
LOG="${LOG:-$HOME/.ddolmeng/state/lead-resume.log}"
WAIT_SERVER_S="${WAIT_SERVER_S:-300}"
WAIT_PANE_S="${WAIT_PANE_S:-120}"
WAIT_READY_S="${WAIT_READY_S:-180}"

mkdir -p "$(dirname "$LOG")"
exec >>"$LOG" 2>&1
log() { echo "$(date '+%F %T') $*"; }
say() { [ -n "$THREAD" ] && { "$HOME/.ddolmeng/thread-send.sh" "$THREAD" "$1" >/dev/null 2>&1 || log "notify failed"; }; return 0; }

if [ -z "$LEAD_SESSION" ] && [ -z "${LEAD_CMD:-}" ]; then
  log "no leadSession in $CONFIG, nothing to resume"
  exit 0
fi

omo_in_pane() {
  herdr pane process-info --pane "$PANE" 2>/dev/null \
    | jq -e '[.result.process_info.foreground_processes[]? | select(.name == "omo" or .argv0 == "omo" or ((.argv[0] // "") | test("/omo$")))] | length > 0' >/dev/null
}

log "start pane=$PANE socket=${HERDR_SOCKET_PATH:-default}"

log "wait for herdr server"
ok=""
for _ in $(seq 1 "$WAIT_SERVER_S"); do
  if herdr pane list >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
if [ -z "$ok" ]; then
  log "herdr server not reachable after ${WAIT_SERVER_S}s, abort"
  say "After the restart the herdr server did not come up, so the Ddolmeng could not start. Run herdr in a terminal and start it (omo --session $LEAD_SESSION)."
  exit 1
fi

log "wait for lead pane"
ok=""
for _ in $(seq 1 "$WAIT_PANE_S"); do
  if herdr pane get "$PANE" >/dev/null 2>&1; then ok=1; break; fi
  sleep 1
done
if [ -z "$ok" ]; then
  log "lead pane $PANE missing, abort"
  say "After the restart herdr is up but the lead pane ($PANE) did not come back. Run herdr in a terminal and start the Ddolmeng (omo --session $LEAD_SESSION)."
  exit 1
fi

if omo_in_pane; then
  log "omo already running in $PANE, nothing to do"
  exit 0
fi
if [ -n "$LEAD_SESSION" ] && pgrep -f "omo.*--session $LEAD_SESSION" >/dev/null 2>&1 && [ -z "${LEAD_CMD:-}" ]; then
  log "lead session already running elsewhere, nothing to do"
  exit 0
fi

sleep 3
log "resume lead in $PANE: $CMD"
if ! herdr pane run "$PANE" "$CMD"; then
  log "pane run failed"
  say "After the restart the command that starts the Ddolmeng failed. Run herdr in a terminal and start it (omo --session $LEAD_SESSION)."
  exit 1
fi

log "wait for lead to be ready"
ready=""
for _ in $(seq 1 "$WAIT_READY_S"); do
  if omo_in_pane; then
    st=$(herdr pane get "$PANE" 2>/dev/null | jq -r '.result.pane.agent_status // "unknown"')
    case "$st" in idle|done) ready=1; break ;; esac
  fi
  sleep 1
done
if [ -z "$ready" ]; then
  if ! omo_in_pane; then
    log "omo did not start in $PANE"
    say "After the restart the Ddolmeng did not start. Run herdr in a terminal and check (omo --session $LEAD_SESSION)."
    exit 1
  fi
  log "agent status not idle after ${WAIT_READY_S}s, sending anyway"
fi
sleep 2

log "send check request"
herdr pane run "$PANE" "$MSG" || log "send failed"
say "The Ddolmeng is back after the restart and is checking its monitors and the gateway."
log "done"
