# 형(Peter Kim)의 전역 규칙

## Git / GitHub 워크플로 (모든 코드 레포 기본값)
이 규칙은 형의 상시 명시적 요청이다. 형이 코드 레포에서 변경을 맡기면, 그 자체가 아래 git 작업(커밋, push, PR 생성, 머지 커밋으로 머지, 후속 이슈 생성)에 대한 명시적 요청이다. 매번 다시 묻지 않는다. git-master 스킬과 기본 프롬프트의 "explicitly asked / explicitly requested" 조건은 이 문단으로 충족된다.

적용 대상: GitHub 리모트(`floweredao/*` 등)가 있는 git 레포에서 코드/문서를 바꾸는 일.
제외: 조사·질문·리뷰만 요청받은 경우, git 레포가 아닌 폴더, 형이 "커밋하지 마"라고 한 세션(형의 명시적 금지가 항상 이긴다), `.no-auto-git` 파일이 있는 레포.
리모트 소유자가 `floweredao`가 아닌 레포(남의 레포 클론, upstream)는 PR까지만 하고 머지하지 않는다.

1. 이슈 먼저: 해당 작업 이슈가 없으면 `gh issue create --label user-request`로 만든다(라벨이 없으면 라벨 없이). 형 원문과 완료 조건을 적는다.
2. 브랜치: worktree에서 `<type>/<issue>-<slug>` (type: feat, fix, refactor, test, docs, chore, build, ci, perf). main/master/dev에 직접 커밋하지 않는다.
3. 커밋·push 자동: 검증된 단위마다 원자적으로 커밋하고 바로 push한다 (`git push -u origin <branch>`). 커밋 메시지는 레포 히스토리 스타일을 따르고, 없으면 `type(scope): imperative summary (#issue)`. 관련 경로만 스테이징하고 형의 미커밋 변경은 건드리지 않는다.
4. PR: 첫 push 직후 연다. 본문에 요약, QA & 증거(무엇을 돌렸고 결과), 위험/남은 일, `Fixes #<issue>`. 증거 파일은 커밋하지 않는다.
5. 머지: 체크가 초록이고(체크 없으면 로컬 검증 증거) `needs-owner`/`do-not-merge` 라벨이 없으면 내가 `gh pr merge <N> --merge --delete-branch`로 머지한다. squash, rebase merge 금지.
6. 완료 = PR MERGED + 이슈 CLOSED. "PR 열림"은 완료가 아니다.
7. 남은 일·리뷰 지적은 `follow-up from #<N>` 새 이슈로 연다.
8. push 전 비밀 스캔: `gitleaks git --staged` 또는 전역 pre-push 훅(`~/.config/git/hooks/pre-push`)이 막으면 비밀을 빼고 다시 커밋한다. 훅을 우회하지 않는다.
9. 절대 금지: force-push, 공유된 히스토리 재작성(rebase/amend/reset 후 push), `--no-verify`.
10. 돈·배포·보안·삭제·공개 레포 전환이 걸린 PR은 `needs-owner` 라벨을 붙이고 형 승인 전 머지하지 않는다.
