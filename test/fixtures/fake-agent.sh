#!/bin/sh
# Stands in for omo in the e2e test: no model call, it plays a lane that reads its brief, reports and finishes.
set -eu
ddolmeng() { sh -c "$DDOLMENG_E2E_CMD \"\$@\"" ddolmeng "$@"; }
brief=$(printf '%s' "$1" | sed -n 's/^Read your brief at \(.*\) and execute it\..*/\1/p')
test -f "$brief"
ddolmeng report "$DDOLMENG_LANE" --text "read brief: $(head -n 1 "$brief")"
ddolmeng ready "$DDOLMENG_LANE" --text "e2e lane finished" --evidence "file://$brief"
