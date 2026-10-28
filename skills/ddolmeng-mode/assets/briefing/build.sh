#!/bin/zsh
# launchd에서 도는 작업은 macOS 보호 폴더(~/Documents)를 열면 권한 창에서 멈춘다.
# 그래서 대시보드 체크아웃의 agent.ts와 변환기를 여기 bin/에 묶어 둔다. 대시보드를 고친 뒤 터미널에서 다시 실행한다.
set -euo pipefail
export PATH="$HOME/.bun/bin:/opt/homebrew/bin:/usr/bin:/bin"
HERE="${0:A:h}"
DASH="${FLOWEREDAO_DIR:-$HOME/Documents/Projects/floweredao-dashboard}"
mkdir -p "$HERE/bin"
( cd "$DASH" && bun build scripts/agent.ts --target bun --outfile "$HERE/bin/agent.js" )
( cd "$DASH" && bun build "$HERE/validate.ts" --target bun --outfile "$HERE/bin/validate.js" )
print -r -- "built $HERE/bin/agent.js $HERE/bin/validate.js"
