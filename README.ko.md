[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어**

<p align="center">
  <img src="skills/ddolmeng-mode/assets/ddolmeng-avatar.png" alt="Ddolmeng" width="120">
</p>

# omo-ddolmeng-mode-experimental

Ddolmeng 모드는 코딩 에이전트 세션 하나를 늘 켜져 있는 메신저 에이전트로 바꿉니다. 사용자는 텔레그램이나 디스코드에서 봇 하나와 이야기합니다. Ddolmeng은 일마다 herdr 탭에 에이전트 세션을 따로 띄워 맡기고, 자기가 띄운 세션을 모두 기억하며, 일이 정말 끝났을 때만 닫습니다. PR이 머지되고, 이슈가 닫히고, 버전이 배포된 다음에요.

스킬(`skills/ddolmeng-mode/SKILL.md`와 references)과 bun + TypeScript로 만든 작은 CLI `ddolmeng`으로 구성됩니다. 아직 실험 단계라 거친 부분이 남아 있어요.

## 설치

```sh
gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh   # private repo: gh auth login first
```

저장소를 `~/.ddolmeng/src`에 받고, 스킬을 `~/.agents/skills/ddolmeng-mode`에 링크하고, `bun link`로 `ddolmeng`을 PATH에 올리고, 예시 설정을 `~/.ddolmeng/config.json`에 복사합니다. 에이전트가 다른 곳에서 스킬을 읽는다면 `SKILLS_DIR`를 지정하세요.

그다음 herdr 안에서 에이전트를 열고 "Ddolmeng mode"라고 말하면 됩니다.

## 빠른 시작

1. 위 설치 명령을 돌립니다. 예시 설정이 `~/.ddolmeng/config.json`으로 복사되고, 아래 단계는 모두 그 파일을 고치는 일입니다.
2. Ddolmeng이 살 herdr pane에서 에이전트를 띄우고, 그 pane에서 `herdr pane current`가 출력하는 값을 `leadPane`에 적습니다. 레인 보고가 그 pane으로 옵니다.
3. 봇 토큰은 환경변수로 줍니다. `DDOLMENG_DISCORD_TOKEN`, `DDOLMENG_TELEGRAM_TOKEN`, `DDOLMENG_SLACK_TOKEN` 중 하나입니다. 디스코드라면 `discord` 블록(`ownerId`, `guildId`, `dmChannelId`, 기본값은 모두 빈 값)도 채우고 봇의 Message Content 인텐트를 켭니다.
4. `defaultCwd`에 레인이 작업할 저장소를, `hooks.threadReply`에 메신저 CLI를 argv 목록으로 적습니다. 그러면 레인이 스스로 진행 상황을 올립니다.
5. 에이전트에게 "Ddolmeng mode"라고 말합니다. 자기를 뭐라고 부를지 묻고, 봇으로 인사한 뒤 모니터를 켭니다.
6. 봇에게 작은 일을 하나 시켜 보세요. `ddolmeng can-launch`는 새 레인을 띄울 여유가 있는지, `ddolmeng sync`는 지금 추적 중인 레인을 알려줍니다.

도구를 하나씩, 단계마다 확인 명령까지 적은 긴 설명은 [`references/setup.md`](skills/ddolmeng-mode/references/setup.md)에 있습니다.

## 필요한 것

- [bun](https://bun.sh) 1.3 이상, git
- [herdr](https://herdr.dev): 레인이 돌아가는 터미널 멀티플렉서
- 스킬을 읽는 코딩 에이전트 ([OmO](https://github.com/code-yeongyu/oh-my-openagent) 기준으로 만들었고, 에이전트 실행 명령은 설정으로 바꿀 수 있습니다)
- PR 머지와 이슈 종료 확인용 `gh`(GitHub CLI), 배포 버전 확인용 `npm`
- 봇 자체를 위한 [agent-messenger](https://github.com/agent-messenger/agent-messenger)

호스트 감시는 macOS에서 전부 동작합니다. 리눅스에서는 부하와 디스크만 보고, 메모리와 스왑은 알 수 없음으로 나옵니다.

## Ddolmeng 이름 짓기

Ddolmeng은 맨 처음에 자기를 뭐라고 부를지 묻습니다. 그냥 "Ddolmeng"도 되고, ShipDdolmeng이나 WorkDdolmeng처럼 끝이 Ddolmeng으로 끝나는 이름도 됩니다. 여러 개를 함께 돌릴 때 구분하기 좋습니다. 정한 이름은 봇 이름과 메시지 끝 서명, 모드 이름에 그대로 쓰입니다. 다음부터는 "ShipDdolmeng mode"라고만 하면 다시 켜집니다.

## 슬랙으로 쓸 때

슬랙을 고르면 Ddolmeng이 한 가지를 더 묻고 답을 기다립니다.

- **사용자 토큰**: 워크스페이스의 실제 멤버로 움직입니다. 유료 좌석이 하나 필요하고 그 비용은 사용자가 냅니다. 그 멤버가 볼 수 있는 건 모두 읽을 수 있고, 초록색 온라인 표시도 유지할 수 있습니다.
- **봇 토큰**: 슬랙 앱으로 움직입니다. 좌석 비용은 없지만, 초대받은 채널과 앱에 준 권한 범위 안에서만 볼 수 있습니다.

## Ddolmeng의 말투

Ddolmeng은 사용자의 말투를 따라갑니다. 짧고 편하게, 소문자로 쓰면 그대로 짧고 편하게 답합니다. 어떤 언어로 쓰든 이모지는 쓰지 않습니다. 할 말이 여러 갈래면 긴 글 하나 대신 짧은 메시지 몇 개로 나눠 보내고, 각 메시지는 준비되는 대로 바로 보냅니다. 일부러 뜸을 들이지 않아요. 계속 바뀌는 진행 상황 하나만은 예외라서, 메시지 하나를 그 자리에서 고쳐 갑니다.

## 설정

설정 파일은 `~/.ddolmeng/config.json` 하나이고, 어느 항목이든 빼도 됩니다. 보통 정해 두는 항목은 아래와 같아요.

| 항목 | 뜻 |
|---|---|
| `leadPane` | Ddolmeng 자신의 herdr pane (`herdr pane current`). 레인 보고가 여기로 옵니다. |
| `laneWorkspace` | 새 레인 탭이 열릴 herdr workspace |
| `defaultCwd` | 레인이 시작하는 디렉터리이자, 레인이 worktree를 만드는 저장소 |
| `agentCommand` | 에이전트 실행 명령. `{model}`, `{prompt}`가 들어간 argv 목록 |
| `hooks.threadReply`, `hooks.threadDone` | 메신저 CLI를 `{thread}`, `{text}`가 들어간 argv 목록으로. 레인 진행 상황을 올리고 완료 표시를 할 때 씁니다. |

나머지(시간, 임계값, heavy 슬롯 수)는 기본값으로 충분합니다. 전체 표는 [`references/scripts.md`](skills/ddolmeng-mode/references/scripts.md)에 있습니다. `DDOLMENG_CONFIG`, `DDOLMENG_STATE_DIR`, `DDOLMENG_LEAD_PANE` 환경변수를 주면 파일 값 대신 그 값을 씁니다.

비밀 값과 기계마다 다른 값은 설정 파일에 넣지 않습니다. 환경변수로, macOS라면 Keychain 항목 이름으로 전달합니다. `DDOLMENG_DISCORD_TOKEN`, `DDOLMENG_TELEGRAM_TOKEN`, `DDOLMENG_SLACK_TOKEN`(사용자 토큰이면 `DDOLMENG_SLACK_COOKIE`도), 음성 메모용 `SONIOX_API_KEY`, 카카오톡 거름망용 `DDOLMENG_JEV_API_KEY`, 그리고 git에 커밋 신원이 아직 없을 때 설치 스크립트가 넣어 줄 `DDOLMENG_GIT_NAME` / `DDOLMENG_GIT_EMAIL`입니다.

카카오톡 거름망은 `~/.ddolmeng/kakao-filter.config.json`을 따로 씁니다. 여기도 모든 항목이 선택입니다. 나와의 채팅 id, 봇이 쓰는 발신자 id, 내 발신자 id, 위임한 방과 우선 방, 내 이름, 사업체 키워드, 분류기 키가 들어 있는 Keychain 항목입니다. 표는 [`references/kakao.md`](skills/ddolmeng-mode/references/kakao.md)에 있습니다.

## 온보딩

처음 설정할 때 Ddolmeng은 아무것도 읽기 전에 먼저 허락을 구합니다. 어떤 도구를 쓰는지, 무슨 일을 왜 하는지, 사용자와 회사가 어떤 곳인지 알아봐도 되느냐고요. 허락해야만 도구를 하나씩 살펴봅니다. 도구마다 어떤 연동을 쓸지, 그게 무엇을 읽는지 설명하고 따로 묻습니다. 예를 들면 "Gmail과 캘린더를 읽는 CLI로 일정과 메일을 지켜봐도 될까요?" 하는 식입니다. 거절한 도구는 건너뛰고, 거절했다는 사실도 기억합니다.

전 과정은 읽기만 합니다. 알게 된 내용은 그때그때 메모리에 적고, 마지막에 무엇을 알게 됐고 무엇이 아직 비어 있는지 짧게 정리해 줍니다. 자세한 절차는 [`references/onboarding.md`](skills/ddolmeng-mode/references/onboarding.md)에 있어요.

## 요청 처리 방식

메시지마다 어떻게 처리할지는 Ddolmeng이 스스로 정합니다.

- 질문, 상태 확인, 조회, 몇 번의 도구 호출로 끝나는 작은 수정은 새 세션 없이 바로 처리합니다.
- PR로 끝나는 코드 작업, 여러 단계짜리 일, 오래 걸리거나 나눠서 돌릴 수 있는 일은 레인을 엽니다. 그 저장소를 맡고 있는 쉬는 레인이 있으면 새로 열지 않고 거기에 맡깁니다.
- 메모리, 디스크, pane 수에 여유가 없으면(`ddolmeng can-launch`가 HOLD) 새 레인을 열지 않습니다. 일을 대기열에 넣고 이유를 알려 줍니다.
- 새 일은 새 스레드에서 시작합니다. 이어지는 일은 원래 스레드로 돌아가고, 레인이 닫혔으면 예전 세션을 다시 엽니다. 짧은 질문은 물어본 자리에서 답합니다.

## 세션 레지스트리

레인마다 `~/.ddolmeng/state/lanes/` 아래에 JSON 파일이 하나씩 생깁니다. 메신저 스레드와 herdr pane, pane과 에이전트 세션 id를 연결하고, 상태(`working`, `done-claimed`, `verified-done`, `not-done`, `closed`)와 그 변화 이력을 남깁니다.

`ddolmeng sync`는 이 기록을 실제로 떠 있는 pane과 비교해서 어긋난 곳을 알려 줍니다. 사라진 pane, 바뀐 세션 id, 끝났다는 걸 증명할 방법이 없는 레인 같은 것들입니다. 아무것도 지우지 않습니다. `--write`를 붙이면 찾은 세션 id를 저장합니다.

## 5분 완료 흐름

레인이 끝났다고 알립니다.

```sh
ddolmeng claim-done fix-login --evidence "merged acme/app#412 (a1b2c3d)"
```

Ddolmeng은 `LANE_DONE_CLAIMED`를 받고, 레인에는 5분 뒤 닫힌다는 메시지가 갑니다. 그 사이에 반대하려면 이렇게 합니다.

```sh
ddolmeng object-done fix-login --reason "changelog 항목이 빠졌음"
```

적은 이유가 레인에 그대로 전달되고, 레인은 고친 뒤 다시 완료를 알립니다. 아무도 반대하지 않으면 시간이 지난 뒤 `ddolmeng watch`가 레인을 닫습니다. 닫기 전에 `Done =` 신호를 모두 실제로 다시 확인하고, worktree에 원격에 올라가지 않은 커밋이나 커밋하지 않은 변경이 있으면 닫지 않습니다. 이때 완료 요청은 이유와 함께 not-done으로 돌아갑니다. watcher를 다시 켜도 5분 시계는 처음부터 다시 세지 않습니다.

### 무엇을 완료로 보나

레인의 `Done =` 줄에는 watcher가 직접 확인할 수 있는 신호를 적습니다.
- PR 머지
- 이슈 종료
- 패키지 버전 배포
- PR로 끝나지 않는 일(로컬 설정, QA, 띄워 둔 서비스)이라면, 종료 코드 0으로 끝나는 명령, 해시나 JSON 값이 맞는 파일, 기대한 상태 코드와 본문으로 응답하는 URL

```
Done = command ["bun","test"] stdout~" 0 fail"; file qa/report.json json:.passed=true; url http://localhost:3000/health body~"ready"
```

watcher는 레인을 닫을 때 셸 없이 이 확인을 직접 다시 돌리고, 레인이 됐다고 한 말을 그대로 믿지 않습니다. 해석할 수 없는 신호는 레인을 띄울 때 거부합니다. 전체 문법은 [`references/sessions.md`](skills/ddolmeng-mode/references/sessions.md)에 있어요.

## 명령

| 명령 | 하는 일 |
|---|---|
| `ddolmeng launch <key> ...` | brief에 레인 footer를 쓰고, 탭을 열고, 에이전트를 시작하고, 시작 오류를 확인 |
| `ddolmeng adopt <key> --pane ID ...` | 이미 돌고 있는 레인을 등록 |
| `ddolmeng sync [--write]` | 레지스트리와 실제 pane 비교, 어긋난 곳 표시 |
| `ddolmeng claim-done` / `object-done` / `close` | 완료 흐름 |
| `ddolmeng watch` | 자동 닫기 watcher. 지속 모니터로 돌립니다 |
| `ddolmeng freshness [--loop MIN]` | 조용해진 레인을 깨우고, 마지막 보고를 스레드에 올림 |
| `ddolmeng dead-panes [--loop MIN]` | 멈춘 에이전트 pane 보고 |
| `ddolmeng guard [--loop MIN]` | 부하, 메모리, 디스크, pane 수 경고 |
| `ddolmeng heavy <label> -- <cmd>` | 슬롯이 비고 부하가 낮을 때만 빌드나 테스트 실행 |

pane에 보내는 글은 항상 인자 하나로 넘기고 셸 문자열을 거치지 않습니다. Enter가 실제로 들어갔는지도 확인합니다.

## 유틸리티

CLI에는 Ddolmeng에게 필요한 메신저 기능도 들어 있습니다. `scripts/src/messenger/` 아래 타입이 붙은 모듈로 가져다 쓸 수도 있어요.

| 명령 | 하는 일 |
|---|---|
| `ddolmeng send slack\|telegram\|discord --to T --text X [--thread ID] [--edit ID]` | 메시지 보내기와 수정. rate limit은 기다렸다 다시 보내고, `$(`가 들어간 글은 거부합니다 |
| `ddolmeng presence slack\|discord` | 계정을 온라인으로 유지. 디스코드 봇은 게이트웨이로, 슬랙 사용자 계정은 1분마다 신호를 보내는 웹 클라이언트 소켓으로 유지합니다 |
| `ddolmeng transcribe <file>` | `hooks.transcribe` 명령으로 음성 메시지를 글로 변환 |
| `ddolmeng can-launch` | 레인을 하나 더 열 여유가 있는지 확인 |
| `ddolmeng inbound slack [--loop MIN]` | 슬랙에서 Ddolmeng에게 온 것을 빠짐없이 잡기. Threads 화면의 읽지 않은 답글, Ddolmeng이 글을 쓴 스레드의 새 답글(태그가 없어도), 읽지 않은 멘션이 있는 DM과 채널 |

명령은 없지만 모듈로 제공되는 기능도 있습니다.
- 텔레그램: "Thinking…"으로 시작하는 `sendMessageDraft` 스트리밍, 포럼 토픽, HTML 표
- 디스코드: 스레드 만들기, 이름 바꾸기, 보관
- 슬랙: 파일 업로드
- `typingWhile`: 작업이 도는 동안 입력 중 표시를 띄워 둡니다

슬랙에서 Ddolmeng이 보내는 메시지는 어떤 함수로 보냈든 그 스레드를 기록해 둡니다. 원시 API 호출로 올린 글 아래에 태그 없이 달린 답글도 놓치지 않는데, 메시지 이벤트만 듣는 방식으로는 이런 답글을 놓칩니다.

토큰은 `DDOLMENG_SLACK_TOKEN`(사용자 토큰이면 `DDOLMENG_SLACK_COOKIE`도), `DDOLMENG_TELEGRAM_TOKEN`, `DDOLMENG_DISCORD_TOKEN`에서 읽습니다.

## 문제가 생기면

| 증상 | 이유와 조치 |
|---|---|
| `ddolmeng: command not found` | `bun link`가 PATH에 닿지 않았습니다. `skills/ddolmeng-mode/scripts`에서 `bun link`를 돌리고 `~/.bun/bin`을 PATH에 넣으세요. |
| 에이전트가 스킬을 모릅니다 | 다른 폴더에서 스킬을 읽는 에이전트입니다. `SKILLS_DIR=<그 폴더>`로 설치를 다시 돌리세요. |
| `install.sh`가 "Still to do" 줄로 끝납니다 | 각 줄은 설치가 대신 못 한 일입니다. 처리한 뒤 다시 돌리면 됩니다. 기존 파일을 덮거나 돌고 있는 서비스를 다시 띄우지 않습니다. |
| `ddolmeng sync`가 pane을 못 찾습니다 | 다른 herdr 서버와 이야기하고 있습니다. `herdr status server`와, 설정했다면 `HERDR_SOCKET_PATH`를 확인하세요. |
| 디스코드 inbound가 4014로 끊깁니다 | Message Content 인텐트가 꺼져 있습니다. Developer Portal의 Bot 화면에서 켜세요. |
| 봇이 아무 말도 안 합니다 | 환경변수에 토큰이 없거나 `ownerId` / `dmChannelId`가 아직 빈 값입니다. |
| 레인이 안 닫힙니다 | `Done =` 신호를 증명할 수 없는 상태입니다. `ddolmeng watch`가 거절 이유를 출력하니 신호를 하나씩 직접 돌려 보세요. |
| 음성 메모가 `[voice]`로만 옵니다 | 음성 인식 키가 없습니다. `SONIOX_API_KEY`를 주거나 Keychain 항목 `soniox-api-key` / `ddolmeng`을 만드세요. |
| 카카오톡 거름망이 전부 깨웁니다 | 분류를 못 하면 일을 흘리기보다 깨우도록 되어 있습니다. 분류기 키(`DDOLMENG_JEV_API_KEY`, 또는 `kakao-filter.config.json`에 적은 Keychain 항목)를 확인하세요. |
| 거름망이 기대한 걸 안 깨웁니다 | 거름망 설정은 기본이 빈 값입니다. `self_chat_ids`, `bot_sender_ids`, `owner_sender_ids`를 내 id로 채우세요. |

## 테스트

CI가 모든 PR과 `main` push에서 테스트, 타입 검사, 그리고 함께 배포되는 셸 스크립트의 문법 검사를 돌립니다([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). 로컬에서는 이렇게 돌립니다.

```sh
cd skills/ddolmeng-mode/scripts
bun install
bun test           # 가짜 herdr, git, gh로 동작을 확인하는 테스트
bunx tsc --noEmit  # 타입 검사
```

실제 pane이나 저장소, GitHub는 건드리지 않아요.

## 기여

이슈를 먼저 열고, `<type>/<issue>-<slug>` 브랜치를 만들고, 돌린 명령과 그 출력을 담은 PR을 올리면 됩니다. 자세한 내용은 [CONTRIBUTING.md](CONTRIBUTING.md)에 있습니다.

## 라이선스

MIT

## OmOMeow에서 옮겨 오기

예전 gist로 OmOMeow 모드를 쓰고 있었다면 봇은 그대로 동작합니다. 네 가지만 바꾸면 Ddolmeng이 됩니다.

1. **Ddolmeng 이름 정하기.** 그냥 "Ddolmeng"이나 ShipDdolmeng, WorkDdolmeng처럼 Ddolmeng으로 끝나는 이름이면 됩니다. 에이전트에게 "이제부터 네 이름은 ShipDdolmeng이고, 이건 ShipDdolmeng mode야"라고 말하세요. 그다음부터는 "OmOMeow mode" 대신 "ShipDdolmeng mode"가 모드를 켜는 말이 됩니다.
2. **봇 이름과 프로필 사진 바꾸기.**
   - 텔레그램: @BotFather에서 `/setname`을 보내고 봇을 고른 뒤 새 이름을 보냅니다. 이어서 `/setuserpic`을 보내고 봇을 고른 뒤 새 이미지를 보냅니다. 기본 Ddolmeng 그림은 [`skills/ddolmeng-mode/assets/ddolmeng-avatar.png`](skills/ddolmeng-mode/assets/ddolmeng-avatar.png)이고, 원하는 이미지로 바꿔도 됩니다. 봇 이름과 사진은 BotFather에서만 바꿀 수 있습니다.
   - 디스코드: Developer Portal에서 애플리케이션을 엽니다. **Bot** 페이지에서 사용자 이름과 아이콘을, **General Information**에서 앱 이름과 아이콘을 바꾸고(같은 기본 그림을 쓰면 됩니다) 저장합니다.
3. **이 저장소 설치하기.** 위의 한 줄 설치를 실행하고 에이전트에게 "ShipDdolmeng mode"라고 말하면, 예전에 붙여 넣던 프롬프트 대신 스킬과 `ddolmeng` CLI를 씁니다.
4. **온보딩 하기.** OmOMeow 때 한 적이 없다면 "온보딩 해 줘"라고 하면 됩니다.

기존 스레드, 토픽, 메모리는 그대로 남습니다.
