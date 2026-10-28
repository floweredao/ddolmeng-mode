#!/bin/zsh
# 형의 대시보드 일일 브리핑 생산기. 슬롯 하나를 모아서 폴더에 쓰고 대시보드에 올린다.
#   briefing.sh <morning|evening|ai-morning|ai-evening> [--quiet] [--date YYYY-MM-DD] [--no-post] [--no-wait] [--mail-only]
# morning은 뉴스와 함께 형이 확인해야 할 메일(Gmail·Naver, zele)도 모아 mail.json으로 올린다. --mail-only는 메일 섹션만 다시 모아 올린다.
# launchd(local.ddolmeng-briefing-*)가 슬롯 시각 30분 전에 불러 미리 모으고, 슬롯 시각(target)까지 기다렸다가 올린다.
# 수동 재실행은 --no-wait로 바로 올린다. target이 이미 지났으면 기다리지 않는다.
set -euo pipefail
export PATH="$HOME/.bun/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

HERE="${0:A:h}"
# launchd에서는 ~/Documents를 열면 macOS 권한 창에서 멈춘다: build.sh가 묶은 bin/*.js만 쓰고, 키는 런타임 폴더에서 읽는다.
RUNTIME="$HOME/Library/Application Support/floweredao"
export FLOWEREDAO_TOKEN="${FLOWEREDAO_TOKEN:-$(jq -r '.omo // empty' "$RUNTIME/data/credentials.json")}"
[[ -n "$FLOWEREDAO_TOKEN" ]] || { print -ru2 -- "omo 키를 찾지 못했다"; exit 78 }
AGENT=(bun "$HERE/bin/agent.js")
STATE="$HOME/.local/share/ddolmeng-mode/state/briefing"
LOGS="$HERE/logs"
MODEL="${BRIEFING_MODEL:-kiro-lb/claude-opus-5-5}"

slot=""; quiet=""; day=""; post=1; wait_target=1; mail_only=0
while (( $# )); do
  case "$1" in
    morning|evening|ai-morning|ai-evening) slot="$1" ;;
    --quiet) quiet="--quiet" ;;
    --date) shift; day="${1:-}" ;;
    --no-post) post=0 ;;
    --no-wait) wait_target=0 ;;
    --mail-only) mail_only=1 ;;
    *) print -ru2 -- "usage: briefing.sh <morning|evening|ai-morning|ai-evening> [--quiet] [--date YYYY-MM-DD] [--no-post] [--no-wait] [--mail-only]"; exit 64 ;;
  esac
  shift
done
[[ -n "$slot" ]] || { print -ru2 -- "slot is required"; exit 64 }
(( mail_only )) && [[ "$slot" != morning ]] && { print -ru2 -- "--mail-only는 morning에서만 쓴다"; exit 64 }

case "$slot" in
  morning) at="08:00" ;;
  evening) at="19:00" ;;
  ai-morning) at="08:10" ;;
  ai-evening) at="19:10" ;;
esac
case "$slot" in morning) label="아침 뉴스" ;; evening) label="저녁 뉴스" ;; ai-morning) label="아침 AI" ;; ai-evening) label="저녁 AI" ;; esac

[[ -n "$day" ]] || day="$(TZ=Asia/Seoul date +%Y-%m-%d)"
target="$(TZ=UTC date -j -f '%Y-%m-%d %H:%M:%S %z' "$day $at:00 +0900" +%Y-%m-%dT%H:%M:%S.000Z)"
out="$STATE/$day-$slot"
mkdir -p "$out" "$LOGS"
exec > >(tee -a "$LOGS/$day-$slot.log") 2>&1

workdir="$(mktemp -d "$out/tmp.XXXXXX")"
# 성공은 따로 알리지 않는다(형: "브리핑 올린건 따로 말 안해도 돼"). 올리는 실행이 실패하면 Discord #general에 알린다.
notify_fail() {
  agent-messenger discordbot message send 1528042121766895679 "형, $day $label 브리핑을 못 올렸어요 (code=$1). 로그: $LOGS/$day-$slot.log" --server 1528042120970240050 >/dev/null \
    || print -r -- "WARN Discord 실패 알림을 보내지 못했다"
}
trap 'c=$?; rm -rf "$workdir"; if (( c != 0 && post )); then notify_fail $c; fi' EXIT
trap 'rm -rf "$workdir"' INT TERM
export TMPDIR="$workdir" NODE_COMPILE_CACHE="$workdir/node-compile-cache" BUN_RUNTIME_TRANSPILER_CACHE_PATH="$workdir/bun-transpiler"

print -r -- "[$(date +%Y-%m-%dT%H:%M:%S%z)] briefing slot=$slot date=$day target=$target out=$out model=$MODEL"

# 형의 기사 반응(좋아요·별로예요·이미 봤어요)이 기사 선택을 이끈다 (CONTRACT.md).
if ! "${AGENT[@]}" --source omo --briefing-reactions --days 30 > "$out/reactions.json" 2>"$workdir/reactions.err"; then
  print -r -- "WARN 반응을 읽지 못했다: $(head -c 300 "$workdir/reactions.err")"
  print -r -- '{"items":[]}' > "$out/reactions.json"
fi

case "$slot" in
  morning|evening) prompt="$HERE/prompts/news.md" ;;
  *) prompt="$HERE/prompts/ai.md" ;;
esac

run_agent() {
  local extra="${1:-}"
  local body="$(<"$prompt")

## 이번 실행
- edition(slot): $slot
$( [[ "$slot" == evening ]] && print -r -- "- 저녁판: domestic·international 각각 5~7건만, 가장 중요한 것부터. (아침판 기준인 10~16건은 이번엔 쓰지 않는다)" )
- 서울 날짜: $day
- targetScheduledAt: $target
- 파일을 쓸 폴더(작업 디렉터리): $out
- 형의 기사 반응 파일: $out/reactions.json
${extra}"
  ( cd "$out" && omo -p --model "$MODEL" --no-model-fallback=true "$body" ) || return $?
}

validate() { bun "$HERE/bin/validate.js" "$out" "$slot" "$target"; }

# 아침 메일: 지난번 올린 메일 창 끝(mail-state.json)부터 지금까지(처음이면 24시간, 최대 72시간). 창은 올리기가 성공해야 전진한다.
mail_state="$STATE/mail-state.json"
mail_ok=0
collect_mail() {
  trap - EXIT INT TERM
  set +e
  local now=$(date +%s) start=$(( $(date +%s) - 86400 )) last le
  last="$(jq -r '.lastWindowEndAt // empty' "$mail_state" 2>/dev/null || true)"
  if [[ -n "$last" ]] && le="$(TZ=UTC date -j -f '%Y-%m-%dT%H:%M:%SZ' "$last" +%s 2>/dev/null)"; then
    start=$(( le > now - 259200 ? le : now - 259200 ))
  fi
  local ws="$(TZ=UTC date -r $start +%Y-%m-%dT%H:%M:%SZ)" we="$(TZ=UTC date -r $now +%Y-%m-%dT%H:%M:%SZ)"
  print -r -- "$we" > "$out/mail-window-end"
  rm -f "$out/mail.json" "$out/mail.rejected.json"
  local body="$(<"$HERE/prompts/mail.md")

## 이번 실행
- 서울 날짜: $day
- targetScheduledAt: $target
- windowStartAt: $ws (epoch $start)
- windowEndAt: $we
- windowHours: $(( (now - start + 3599) / 3600 ))
- 파일을 쓸 폴더(작업 디렉터리): $out"
  local report code
  for attempt in 1 2; do
    print -r -- "--- 메일 수집 ${attempt}차 window=$ws..$we"
    ( cd "$out" && omo -p --model "$MODEL" --no-model-fallback=true "$body" ) || print -r -- "WARN 메일 에이전트가 0이 아닌 코드로 끝났다"
    if [[ -f "$out/mail.json" ]]; then
      report="$(bun "$HERE/bin/validate.js" "$out" mail "$target")"; code=$?
      print -r -- "$report"
      (( code == 0 )) && return 0
      mv "$out/mail.json" "$out/mail.rejected.json"
      body="$body

## 앞선 시도의 문제
아래 검사 결과를 고쳐서 mail.json을 다시 써라. 앞선 파일은 mail.rejected.json이다.
$report"
    else
      print -r -- "WARN mail.json이 없다"
    fi
  done
  return 1
}
if [[ "$slot" == morning ]]; then
  collect_mail > "$out/mail-agent.log" 2>&1 &
  mail_pid=$!
fi

if (( mail_only )); then
  print -r -- "--- --mail-only: 뉴스는 모으지 않는다"
  code=0
else
print -r -- "--- 수집 1차"
run_agent || print -r -- "WARN 에이전트가 0이 아닌 코드로 끝났다; 그래도 결과를 검사한다"
set +e
report="$(validate)"; code=$?
set -e
print -r -- "$report"

if (( code != 0 )); then
  print -r -- "--- 수집 2차 (1차 검사 실패: code=$code)"
  run_agent "
## 앞선 시도의 문제
아래 검사 결과를 고쳐서 같은 폴더의 파일을 다시 써라. 이미 확인된 항목은 지우지 말고 부족한 것만 채워라.
$report" || print -r -- "WARN 재시도도 0이 아닌 코드로 끝났다"
  set +e
  report="$(validate)"; code=$?
  set -e
  print -r -- "$report"
fi

if (( code == 1 )); then
  print -r -- "FAIL 형식이 어긋나 올리지 않는다"
  exit 1
fi
if (( code == 3 )); then
  print -r -- "FAIL 올릴 기사가 없다"
  exit 3
fi
(( code == 2 )) && print -r -- "WARN 일부 섹션이 비었다; 있는 것만 올린다"
fi

if [[ "$slot" == morning ]]; then
  set +e; wait $mail_pid; mail_code=$?; set -e
  print -r -- "--- 메일 수집 기록"; cat "$out/mail-agent.log"
  if (( mail_code == 0 )) && [[ -f "$out/mail.json" ]]; then
    mail_ok=1
  else
    rm -f "$out/mail.json"
    print -r -- "WARN 메일 섹션을 만들지 못했다; 뉴스만 올린다"
    (( mail_only )) && { print -r -- "FAIL 올릴 메일 섹션이 없다"; exit 4 }
    if (( post )); then
      agent-messenger discordbot message send 1528042121766895679 "형, $day 아침 브리핑에 메일 섹션을 못 넣었어요. 로그: $out/mail-agent.log" --server 1528042120970240050 >/dev/null \
        || print -r -- "WARN Discord 메일 실패 알림을 보내지 못했다"
    fi
  fi
fi

if (( post )); then
  # 슬롯 시각에 올라가도록 target까지 기다린다. 잠자기에서 깨어나도 맞도록 짧게 나눠 잔다.
  if (( wait_target )); then
    target_epoch="$(TZ=UTC date -j -f '%Y-%m-%dT%H:%M:%S' "${target%.000Z}" +%s)"
    if (( $(date +%s) < target_epoch )); then
      print -r -- "--- $target 까지 기다린다 ($(( target_epoch - $(date +%s) ))초)"
      while (( (left = target_epoch - $(date +%s)) > 0 )); do sleep $(( left < 20 ? left : 20 )); done
    fi
  fi
  print -r -- "--- 올리기 [$(date +%Y-%m-%dT%H:%M:%S%z)]"
  args=(--source omo --briefing "$out")
  [[ -n "$quiet" ]] && args+=("$quiet")
  (( mail_only )) && args+=(--sections mail)
  "${AGENT[@]}" "${args[@]}"
  if (( mail_ok )); then
    print -r -- "{\"lastWindowEndAt\":\"$(<"$out/mail-window-end")\"}" > "$mail_state"
    print -r -- "메일 창 전진: $(<"$mail_state")"
  fi
else
  print -r -- "--- --no-post: 올리지 않는다"
fi

# 60일보다 오래된 브리핑 폴더는 지운다.
find "$STATE" -maxdepth 1 -type d -name '20*' -mtime +60 -exec rm -rf {} + 2>/dev/null || true
print -r -- "[$(date +%Y-%m-%dT%H:%M:%S%z)] 끝 slot=$slot"
