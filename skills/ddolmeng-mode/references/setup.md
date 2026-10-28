# Setup

Run these once, in order. Stop and ask the owner wherever a step needs their choice or their hand.

## 1. herdr

herdr is the terminal multiplexer the Ddolmeng runs in. Every lane is a herdr tab, and herdr lets you read a pane, type into it and see which process runs there.

```sh
curl -fsSL https://herdr.dev/install.sh | sh
herdr integration install pi        # or the integration for the agent you run in
herdr --skill                       # load its skill unless it is already in your context
```

On macOS, run the herdr server as a LaunchAgent so it starts at login and is restarted after a crash. `install.sh` sets it up when no server is running yet; to move a running setup over, follow `references/herdr-launchagent.md` (a server restart ends every pane process).

## 2. Messenger

Install agent-messenger (github.com/agent-messenger/agent-messenger) and read which platforms it supports. Ask the owner which one to use and wait for the answer.

agent-messenger wraps part of each platform. Read the platform's current bot API changelog and call the API directly for the rest:

- Telegram: stream a reply as it grows and show "Thinking…" with message drafts, send rich messages for tables and headings, and use topics in the private chat (turn on threaded mode in BotFather's mini app; there is no API for that switch).
- Discord: edit your own messages to grow them, and use threads.

### Discord (the default)

- In the Developer Portal, under **Bot**, turn on the **Message Content** intent. Without it the gateway closes with 4014 and `ddolmeng inbound discord` prints an `INBOUND_ERROR` saying so.
- The bot token is read from `DDOLMENG_DISCORD_TOKEN`, else from agent-messenger's login file (`~/.config/agent-messenger/discordbot-credentials.json`, the current bot's `token`). It is never written to the config or the repo.
- Fill the `discord` block of the config: `ownerId` (the owner's user id), `guildId` (the server), `dmChannelId` (the owner's DM channel with the bot), `catchupMs` (default 120000).
- Replies: `ddolmeng send discord --to <thread> --text T --reply-latest` posts as a reply to the owner's newest message there, without a ping, so consecutive messages do not merge into one block. A literal `\n` in the text becomes a newline.
- New work, new thread: `ddolmeng thread discord --channel <id> --name N` creates a public thread straight in the channel, adds the owner, and prints its id for `ddolmeng launch --thread discord:<id>`.
- `install.sh` writes `~/.ddolmeng/thread-send.sh <thread> <text>` and `~/.ddolmeng/thread-create.sh <channel> <name>` as thin wrappers over these two commands, for lanes and hooks.

### If the owner picks Slack: user token or bot token

Ask which mode, give the trade-off as a short list, and wait for the choice:

- **User token**: the Ddolmeng acts as a real member of the workspace.
  - It needs a paid seat, which the owner pays for.
  - It reads everything that member can see.
  - It can keep a green online dot (`ddolmeng presence slack`).
- **Bot token**: the Ddolmeng is a Slack app.
  - There's no seat cost.
  - It only sees channels it is invited to, within the scopes the app was granted.
  - It shows as an app, not a person.

Record the choice. With a user token, set `DDOLMENG_SLACK_TOKEN` and `DDOLMENG_SLACK_COOKIE` (the `d` cookie from that member's browser session). With a bot token, set `DDOLMENG_SLACK_TOKEN` to the `xoxb-` token.

## 3. Bot

Finish every login in the browser. Create the bot with agent-messenger and finish its setup. Then give it its avatar: the default is `assets/ddolmeng-avatar.png` in this skill, and the owner can swap in any image.

- **Telegram**: @BotFather → `/setuserpic` → pick the bot → send the image.
- **Discord**: Developer Portal → your application → **General Information** → App Icon, and **Bot** → Icon.
- **Slack**:
  - bot token: the app's **Basic Information** → Display Information → App icon;
  - user token: the member's profile photo (`users.setPhoto`, or the profile page).

Greet the owner through the bot before doing anything else.

## 4. Scripts

```sh
cd skills/ddolmeng-mode/scripts && bun install && bun link    # puts `ddolmeng` on PATH
mkdir -p ~/.ddolmeng && cp ../references/config.example.json ~/.ddolmeng/config.json
```

Then edit `~/.ddolmeng/config.json`: at least `leadPane` (your own herdr pane, from `herdr pane current`), `laneWorkspace`, `defaultCwd`, the `discord` block, and the two hooks if you want lane threads updated automatically. `references/scripts.md` explains every field.

Lanes start with `omo {prompt}` and no model, so omo uses its own default and fallback chain. `ddolmeng launch --model M` still works: it adds `--model M` before the prompt.

### KakaoTalk (standard part)

The KakaoTalk watcher and sender are part of the default setup. Details: `references/kakao.md`.

1. lazykatok from the fork `github.com/floweredao/lazykatok` (main), built with `cargo build --release`, run through the `~/.local/bin/lazykatok` wrapper. `install.sh` does this when `cargo` is present.
2. KakaoTalk desktop logged in, and Accessibility for the terminal app herdr runs in.
3. The classifier key in the Keychain (service and account names in `references/kakao.md`), with the first access allowed once.
4. `lazykatok sync --source macos`, then one `ddolmeng kakao-send` to your own chat (나와의 채팅) and check it in `lazykatok transcript`.
5. Arm the monitor in the table below.

## 5. Monitors

Arm these as persistent monitors in your own session. **Wake budget:** a monitor wakes the lead at most 12 times an hour by default, so messages arriving in between are batched into one wake every 5 minutes (measured 114-250 s reply delays). Register the inbound monitors with `wakes_per_hour: 360` (about one wake every 10 s). It is a per-monitor setting; the global setting stays as it is, and the other monitors are fine on the default.

| Monitor | Command | Filter | `wakes_per_hour` |
|---|---|---|---|
| Discord inbound | `ddolmeng inbound discord` | `^(INBOUND\|PRESENCE_)` | 360 |
| KakaoTalk inbound | `set -o pipefail; lazykatok watch --source macos --format jsonl \| ddolmeng kakao-filter` | `^KAKAO_WAKE ` | 360 |
| done flow | `ddolmeng watch` | `^LANE_` | default |
| dead panes | `ddolmeng dead-panes --loop 3` | `^DEAD_PANE` | default |
| host guard | `ddolmeng guard --loop 1` | `^HOST_GUARD` | default |
| freshness | `ddolmeng freshness --loop 5` | `^(NUDGED\|POSTED\|NO-REPORT\|UNACKED\|NOT-SENT)` | default |
| Apple apps (macOS, optional) | `ddolmeng apple-watch` | `^APPLE_EVENT` | default |
| Slack inbound (Slack only) | `ddolmeng inbound slack --loop 1` | `^INBOUND` | 360 |
| presence (Slack only) | `ddolmeng presence slack` | `^PRESENCE_READY` | default |

Discord inbound also holds the bot's online presence, so do not run `ddolmeng presence discord` next to it: two sessions on one bot token can knock each other off.

An `INBOUND` line reads `INBOUND channel=<name>(<id>) msg=<id> "<text>" reply_to=<id> "<first 120 chars>" via=gateway|catchup-ready|catchup-periodic sent=<message time> at=<print time>`. `sent` against `at` shows where a delay came from. The eyes reaction is added when the line is printed; remove it once your answer is out: `ddolmeng react discord --channel <id> --msg <id> --remove`. To test without reactions or touching the real seen file: `DDOLMENG_SEEN_FILE=/tmp/seen.json ddolmeng inbound discord --dry`.

### Scheduled posts

A launchd job that prepares a post (a morning briefing, a digest) starts early to have time to gather. If it finishes early, it must still post at its slot time: end the job with `ddolmeng wait-until <slot ISO time>` before posting, and give manual reruns a `--no-wait` flag that skips it. A slot already past does not wait.

## 6. First look around

Once the bot is live, explore the machine: running coding-agent sessions, the tools in use, recent logs. Write what you find into memory, and adopt any running lanes with `ddolmeng adopt`.
