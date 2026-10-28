# Setup

Run these once, in order. Stop and ask the owner wherever a step needs their choice or their hand.

## 0. New Mac, top to bottom

The checklist for rebuilding the owner's Ddolmeng on a fresh Mac. Every box is either a command or one thing only the owner can do (marked **owner**). Details are in the sections below.

1. **owner** Sign in to macOS, iCloud and the App Store. Keep FileVault on (automatic login stays off; see `herdr-launchagent.md`, After every login).
2. Tools: Xcode command line tools (`xcode-select --install`), Homebrew, then `brew install jq gh gitleaks age tailscale`, bun (`curl -fsSL https://bun.sh/install | bash`), rustup for KakaoTalk (`curl https://sh.rustup.rs -sSf | sh`), herdr (section 1), omo, agent-messenger and zele (`npm i -g zele`).
3. **owner** `gh auth login` as floweredao, then `gh auth setup-git` so the private repos clone.
4. Bootstrap, one command:
   ```sh
   gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh
   ```
   It installs the skill and the `ddolmeng` CLI, the thread helpers, lazykatok from the floweredao fork, the herdr server LaunchAgent, the post-login lead resume, the permission check, the Soniox transcriber, the global omo `AGENTS.md` and the gitleaks pre-push hook, the four briefing jobs and (when collie is installed) the collie bridge. It never overwrites a file or restarts a running service, so it is safe to run again; it ends with a "Still to do" list. Run it again after each **owner** step that adds a tool.
5. **owner** Secrets, by name only (section Secrets). Restore them from `floweredao/lazymac-private` with its `bin/secrets-restore.sh` (the owner types the age passphrase), or log in again where the table says so.
6. Start herdr from the terminal app once (`herdr`), then open the lead pane and start the lead there: `cd ~/Documents/ddolmeng && omo`. Write its pane id (`herdr pane current`) as `leadPane` and its session id as `leadSession` (with `leadCwd`, `resumeThread`) into `~/.ddolmeng/config.json`, and fill `laneWorkspace`, `workspaces`, `defaultCwd` and the `discord` block.
7. From inside herdr: `~/.ddolmeng/permcheck.sh --request`, then **owner** grants everything it lists in one pass (section Permissions), then `~/.ddolmeng/permcheck.sh` must print no `MISSING` line except apps that are not set up yet.
8. **owner** Tailscale: log in, and check the machine name (`tailscale status --self`). Links, ACLs and `COLLIE_TAILSCALE_HOSTS` use that exact name (today `peters-macbook-pro`); a reinstalled Mac often comes back as `<name>-1`, so rename it in the admin console or update every place that uses it.
9. **owner** KakaoTalk desktop logged in; then section 4, KakaoTalk.
10. Briefing: clone `floweredao/floweredao-dashboard` to `~/Documents/Projects/floweredao-dashboard`, run `~/.local/share/ddolmeng-briefing/build.sh`, run `install.sh` again so the four jobs load (section Briefing).
11. Tell the lead "Ddolmeng mode". It arms the monitors in section 5 (inbound ones with `wakes_per_hour: 360`), greets the owner through the bot, and adopts nothing until lanes exist.
12. Restore memory: the lead's memory repo (`floweredao/ddolmeng-memory`) holds the owner's rules (tone, delegation, threads, parked lanes). Point omo's memory at it before the first real request.
13. Check: `ddolmeng sync`, `ddolmeng can-launch`, one owner message answered as a reply with the eyes reaction added and removed, one `ddolmeng kakao-send` to the owner's own chat, `launchctl list | grep -E 'herdr|ddolmeng'`.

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

`install.sh` (section 0) does this; by hand it is:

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

## Permissions (macOS)

Privacy permissions belong to the process that started the agent. Once the herdr server runs under launchd, that is **herdr** (`~/.local/bin/herdr`), not the terminal app: grant everything to herdr. A rebuilt herdr (new ad-hoc signature), a new path, or starting the agent another way can drop them again, so run `~/.ddolmeng/permcheck.sh` after any such change.

In System Settings > Privacy & Security, turn on herdr in each list (add it with + and Cmd+Shift+G `~/.local/bin/herdr` when it is missing):

- Screen & System Audio Recording, Accessibility, Input Monitoring, Full Disk Access: these take effect after a herdr server restart (`launchctl kickstart -k gui/$(id -u)/dev.herdr.server` ends every pane process, so the owner decides when).
- Automation, under herdr: Reminders, Calendar, Notes, Contacts, KakaoTalk, System Events, Finder, Messages, Ghostty, Aside, Terminal. Microphone, Camera, Local Network. These apply at once.
- Developer Tools: add herdr by hand (there is no prompt).
- Also add, in Accessibility, Screen Recording and Full Disk Access: `~/.bun/bin/bun` (launchd jobs that read Messages), `~/.local/bin/omo`, `~/src/lazykatok/target/release/lazykatok`, and collie's current binary (its versioned path changes on update, so re-add it after one).

`permcheck.sh` builds `~/.ddolmeng/bin/permprobe` from `assets/permprobe/` with `swiftc` on first run and prints `ok` or `MISSING` for screen, accessibility, input, microphone, camera, Full Disk Access (a read of Messages' `chat.db`) and each automation target; an app that does not answer in 10 seconds is waiting on a consent prompt. `--request` raises the prompts that macOS can raise. Developer Tools cannot be read; check it by eye.

## Secrets (names only)

No value is ever written into the config, the repo, a log or a message. Where each one lives:

| What | Where (name) | Used by |
|---|---|---|
| Discord bot token | env `DDOLMENG_DISCORD_TOKEN`, else agent-messenger's `~/.config/agent-messenger/discordbot-credentials.json` (log in with agent-messenger) | `ddolmeng inbound/send/thread/react discord` |
| KakaoTalk classifier key | Keychain service `com.speech2text.credentials`, account `jev` | `ddolmeng kakao-filter` |
| Soniox speech-to-text key | Keychain service `soniox-api-key`, account `ddolmeng` | `~/.ddolmeng/soniox-stt.ts` (`hooks.transcribe`) |
| Gmail | zele's own OAuth store (`zele login`) | briefing mail, mail lookups |
| Naver mail | zele's store (IMAP app password named "zele"); copy in Keychain service `zele-naver-imap` | briefing mail |
| Dashboard upload key | `~/Library/Application Support/floweredao/data/credentials.json` field `omo`, or env `FLOWEREDAO_TOKEN` | briefing upload |
| Backup encryption | Keychain service `ddolmeng-backup-age` | hourly backup |
| GitHub | gh's keyring (`gh auth login`) | every repo, Done signals |
| Slack / Telegram (only if used) | env `DDOLMENG_SLACK_TOKEN`, `DDOLMENG_SLACK_COOKIE`, `DDOLMENG_TELEGRAM_TOKEN` | `ddolmeng send`, inbound |

The first read of each Keychain item from a launchd job raises "allow access"; the owner clicks Always Allow once.

## Briefing

`install.sh` copies `assets/briefing/` to `~/.local/share/ddolmeng-briefing/` and writes `local.ddolmeng-briefing-{morning,ai-morning,evening,ai-evening}` (07:30, 07:40, 18:30, 18:40). It loads them only once `bin/agent.js` exists, which `build.sh` bundles from the dashboard checkout (launchd jobs must not open `~/Documents`, so the job runs only the bundled copies).

- Each job starts 30 minutes early, gathers with `omo -p`, validates, and waits until its slot time (08:00, 08:10, 19:00, 19:10) before uploading. Manual reruns: `--no-wait` posts at once, `--no-post` posts nothing, `--date YYYY-MM-DD` picks the day.
- Morning also gathers mail (Gmail and Naver through zele, read-only) since the last successful upload into `mail.json` (`prompts/mail.md`, checked by `validate.ts mail`); `--mail-only` reposts just that section.
- A successful upload sends no Discord message (the owner sees it on the dashboard). A failed upload, or a morning without its mail section, posts one failure line with the log path to #general.

## Global git rules

The owner's standing GitHub workflow for every repo is `~/.omo/agent/AGENTS.md` (from `assets/omo-AGENTS.md`): an issue first, a `<type>/<issue>-<slug>` branch, commits pushed as they are verified, a PR with `Fixes #N` and evidence, a merge commit by the agent once checks are green, follow-ups as new issues, no force-push or `--no-verify`. `install.sh` also sets `core.hooksPath` to `~/.config/git/hooks`: `pre-push` scans the pushed range with gitleaks and stops the push on a finding, and `_chain` (linked under every other hook name) still runs each repo's own `.git/hooks/<name>`. A repo with its own local `core.hooksPath` (husky, lefthook) skips the global scan.

## collie and Tailscale

collie bridges herdr to the owner's phone over Tailscale (`herdr.collie`, port 8787). Install collie with its own installer so `~/.local/share/collie/current` exists, then `install.sh` writes the LaunchAgent with `COLLIE_TAILSCALE_HOSTS` taken from `tailscale status --json` (the machine's DNS name and both addresses). If the Mac was renamed in Tailscale, edit that value and restart only collie: `launchctl kickstart -k gui/$(id -u)/herdr.collie`.

## 6. First look around

Once the bot is live, explore the machine: running coding-agent sessions, the tools in use, recent logs. Write what you find into memory, and adopt any running lanes with `ddolmeng adopt`.
