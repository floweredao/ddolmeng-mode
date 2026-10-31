# Setup

This sets up the Ddolmeng's own tools, its hands and feet, on a fresh Mac. Services built around the owner's life (ledgers, dashboards, briefings, phone bridges) are not part of it.

Every step below has three parts: what `install.sh` installs, what only the owner can do (**owner**: a login, a key, a permission), and a verify command. `~/.ddolmeng/doctor.sh` runs every verify command at once and prints one `ok` or `MISSING` line per tool; it is read-only and never prints a secret. Run it after each step, and stop and ask the owner wherever a step needs their hand.

## 0. Bootstrap, one command

**owner** Sign in to macOS, iCloud and the App Store, install Xcode from the App Store and open it once (iPhone control needs full Xcode), and install Homebrew (https://brew.sh). Then:

```sh
xcode-select --install; brew install gh && gh auth login && gh auth setup-git && \
  gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh
```

`install.sh` installs every tool in sections 1-9 that is not on PATH yet, links this skill and the `ddolmeng` CLI, and writes the LaunchAgents, helpers and MCP entries. Sections 10-16 are optional: it asks yes/no for each one before installing it (no answer in 60 seconds = skip). Without a terminal it installs none of them unless `DDOLMENG_OPTIONAL="iphone aside computer wrangler tailscale instabox skills"` (or `all`) names them. Answers are kept in `~/.ddolmeng/optional-tools`, so a rerun does not ask again; delete a line there to be asked again. It never overwrites a file or restarts a running service, so it is safe to run again; it ends with a "Still to do" list. Run it again after each **owner** step that adds a tool. `DDOLMENG_SKIP="tools kakao iphone skills git"` skips parts.

Verify: `~/.ddolmeng/doctor.sh` (the rest of this file fixes each `MISSING` line; optional tools that were not chosen print `skipped`).

## 1. Base tools

- Installs: bun, jq, gh, gitleaks, node/npm, rust (cargo, for KakaoTalk), through Homebrew and bun's installer.
- Verify: `bun --version && jq --version && gh --version && npm --version && cargo --version`.

## 2. herdr

herdr is the terminal multiplexer the Ddolmeng runs in. Every lane is a herdr tab, and herdr lets you read a pane, type into it and see which process runs there.

- Installs: herdr (`curl -fsSL https://herdr.dev/install.sh | sh`); the server LaunchAgent `dev.herdr.server` (starts at login, restarted after a crash; loaded only when no server runs yet, otherwise written disabled, see `herdr-launchagent.md`); the post-login lead resume `dev.ddolmeng.lead-resume` with `~/.ddolmeng/lead-resume.sh`; the permission check `~/.ddolmeng/permcheck.sh`.
- **owner** Start herdr once from the terminal app (`herdr`), open the lead pane and start the lead there: `cd ~/Documents/ddolmeng && omo`. Then write `leadPane` (`herdr pane current`), `leadSession` (the lead's omo session id), `leadCwd` and `resumeThread` into `~/.ddolmeng/config.json`. Keep FileVault on; reboot on purpose with `sudo fdesetup authrestart` (`herdr-launchagent.md`, After every login).
- **owner** macOS permissions for herdr: below.
- Verify: `herdr status server` says running, `launchctl print gui/$(id -u)/dev.herdr.server | grep state`, `ls ~/Library/LaunchAgents/dev.ddolmeng.lead-resume.plist`.

### herdr's permissions (required)

Privacy permissions belong to the process that started the agent. Once the herdr server runs under launchd, that is **herdr** (`~/.local/bin/herdr`), not the terminal app: grant everything to herdr. A rebuilt herdr (new ad-hoc signature), a new path, or starting the agent another way can drop them again, so run `~/.ddolmeng/permcheck.sh` after any such change.

**owner** In System Settings > Privacy & Security, turn on herdr in each list (add it with + and Cmd+Shift+G `~/.local/bin/herdr` when it is missing):

- Accessibility and Full Disk Access (KakaoTalk send, Notes): these take effect after a herdr server restart (`launchctl kickstart -k gui/$(id -u)/dev.herdr.server` ends every pane process, so the owner decides when).
- Automation, under herdr: Reminders, Calendar, Notes, Contacts, KakaoTalk, System Events, Finder, Messages, Terminal. Microphone, Local Network. These apply at once.

Verify: from inside herdr, `~/.ddolmeng/permcheck.sh --request` raises the prompts macOS can raise; then `~/.ddolmeng/permcheck.sh` must print no `MISSING` line for these (screen, input and camera lines belong to section 12 and may stay `MISSING` when computer use was not chosen). It builds `~/.ddolmeng/bin/permprobe` from `assets/permprobe/` with `swiftc` on first run; an app that does not answer in 10 seconds is waiting on a consent prompt.

## 3. omo and the global git rules

- Installs: omo (`curl -fsSL https://get.omo.dev/install.sh | bash`), the global `~/.omo/agent/AGENTS.md` (from `assets/omo-AGENTS.md`), the gitleaks `pre-push` hook in `~/.config/git/hooks` with `core.hooksPath`, and git defaults (`init.defaultBranch main`, `push.autoSetupRemote`, `pull.ff only`, the commit identity).
- **owner** Sign omo in to the model providers (`omo`, then its login flow); `gh auth login` was done in section 0.
- Verify: `omo --version`, `gh auth status`, `gitleaks version`, `git config --global core.hooksPath`.

`AGENTS.md` is the owner's standing GitHub workflow for every repo: an issue first, a `<type>/<issue>-<slug>` branch, commits pushed as they are verified, a PR with `Fixes #N` and evidence, a merge commit by the agent once checks are green, follow-ups as new issues, no force-push or `--no-verify`. `pre-push` scans the pushed range with gitleaks and stops the push on a finding; `_chain` (linked under every other hook name) still runs each repo's own `.git/hooks/<name>`. A repo with its own local `core.hooksPath` (husky, lefthook) skips the global scan.

## 4. Messenger and the `ddolmeng` CLI

- Installs: agent-messenger (`npm install -g agent-messenger@2.39.1`), the `ddolmeng` CLI (`bun link` from `scripts/`: launch, adopt, sync, tell, close, claim-done, watch, freshness, dead-panes, guard, can-launch, heavy, send, thread, react, inbound, wait-until), `~/.ddolmeng/config.json` from `config.example.json`, and the thread helpers `~/.ddolmeng/thread-send.sh <thread> <text>` and `~/.ddolmeng/thread-create.sh <channel> <name>`.
- **owner** Log the bot in with agent-messenger (`agent-messenger discordbot auth ...`), turn on the Message Content intent (below), and fill the config: `laneWorkspace`, `workspaces`, `defaultCwd`, and the `discord` block.
- Verify: `agent-messenger discordbot whoami` shows `"bot":true`; `ddolmeng sync`; `ddolmeng can-launch`; one owner message answered as a reply, with the eyes reaction added and then removed.

agent-messenger wraps part of each platform. Read the platform's current bot API changelog and call the API directly for the rest:

- Telegram: stream a reply as it grows and show "Thinking…" with message drafts, send rich messages for tables and headings, and use topics in the private chat (turn on threaded mode in BotFather's mini app; there is no API for that switch).
- Discord: edit your own messages to grow them, and use threads.

### Discord (the default)

- In the Developer Portal, under **Bot**, turn on the **Message Content** intent. Without it the gateway closes with 4014 and `ddolmeng inbound discord` prints an `INBOUND_ERROR` saying so.
- The bot token is read from `DDOLMENG_DISCORD_TOKEN`, else from agent-messenger's login file (`~/.config/agent-messenger/discordbot-credentials.json`, the current bot's `token`). It is never written to the config or the repo.
- Fill the `discord` block of the config: `ownerId` (the owner's user id), `guildId` (the server), `dmChannelId` (the owner's DM channel with the bot), `catchupMs` (default 120000).
- Replies: `ddolmeng send discord --to <thread> --text T --reply-latest` posts as a reply to the owner's newest message there, without a ping, so consecutive messages do not merge into one block. A literal `\n` in the text becomes a newline.
- New work, new thread: `ddolmeng thread discord --channel <id> --name N` creates a public thread straight in the channel, adds the owner, and prints its id for `ddolmeng launch --thread discord:<id>`.
- Eyes: `ddolmeng inbound discord` adds the eyes reaction when it prints an `INBOUND` line; remove it once the answer is out with `ddolmeng react discord --channel <id> --msg <id> --remove`.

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

### Bot avatar

Give the bot its avatar: the default is `assets/ddolmeng-avatar.png` in this skill, and the owner can swap in any image.

- **Telegram**: @BotFather → `/setuserpic` → pick the bot → send the image.
- **Discord**: Developer Portal → your application → **General Information** → App Icon, and **Bot** → Icon.
- **Slack**: bot token: the app's **Basic Information** → Display Information → App icon; user token: the member's profile photo.

Greet the owner through the bot before doing anything else.

Lanes start with `omo {prompt}` and no model, so omo uses its own default and fallback chain. `ddolmeng launch --model M` still works: it adds `--model M` before the prompt. `references/scripts.md` explains every config field and command.

## 5. Monitors and the wake budget

Arm these as persistent monitors in the lead's own session. **Wake budget:** a monitor wakes the lead at most 12 times an hour by default, so messages arriving in between are batched into one wake every 5 minutes (measured 114-250 s reply delays). Register the inbound monitors with `wakes_per_hour: 360` (about one wake every 10 s). It is a per-monitor setting; the global setting stays as it is, and the other monitors are fine on the default.

| Monitor | Command | Filter | `wakes_per_hour` |
|---|---|---|---|
| Discord inbound | `ddolmeng inbound discord` | `^(INBOUND\|PRESENCE_)` | 360 |
| KakaoTalk inbound | `set -o pipefail; lazykatok watch --source macos --format jsonl \| ddolmeng kakao-filter` | `^KAKAO_WAKE ` | 360 |
| done flow | `ddolmeng watch` | `^LANE_` | default |
| dead panes | `ddolmeng dead-panes --loop 3` | `^DEAD_PANE` | default |
| host guard | `ddolmeng guard --loop 1` | `^HOST_GUARD` | default |
| freshness | `ddolmeng freshness --loop 5` | `^(NUDGED\|POSTED\|NO-REPORT\|UNACKED\|NOT-SENT)` | default |
| Apple apps (macOS) | `ddolmeng apple-watch` | `^APPLE_EVENT` | default |
| Slack inbound (Slack only) | `ddolmeng inbound slack --loop 1` | `^INBOUND` | 360 |
| presence (Slack only) | `ddolmeng presence slack` | `^PRESENCE_READY` | default |

- Verify: doctor.sh reads the lead session's monitor file and counts the monitors at 360 an hour (expect 2).

Discord inbound also holds the bot's online presence, so do not run `ddolmeng presence discord` next to it: two sessions on one bot token can knock each other off.

An `INBOUND` line reads `INBOUND channel=<name>(<id>) msg=<id> "<text>" reply_to=<id> "<first 120 chars>" via=gateway|catchup-ready|catchup-periodic sent=<message time> at=<print time>`. `sent` against `at` shows where a delay came from. To test without reactions or touching the real seen file: `DDOLMENG_SEEN_FILE=/tmp/seen.json ddolmeng inbound discord --dry` (not next to a live gateway on the same token).

A scheduled job that prepares a post early must still post at its slot time: end it with `ddolmeng wait-until <slot ISO time>` before posting, and give manual reruns a `--no-wait` flag that skips it.

## 6. Voice transcription

- Installs: `~/.ddolmeng/soniox-stt.ts`, wired as `hooks.transcribe` in `config.example.json`. `ddolmeng inbound discord` turns voice notes into `[voice] ...` with it, and `ddolmeng transcribe <audio-file>` prints a transcript.
- **owner** The Soniox API key: either `SONIOX_API_KEY` in the environment of whatever runs the hook, or the Keychain item `security add-generic-password -s soniox-api-key -a ddolmeng -w` (prompts for the value). `SONIOX_KEYCHAIN_SERVICE` / `SONIOX_KEYCHAIN_ACCOUNT` pick another item.
- Verify: `security find-generic-password -s soniox-api-key -a ddolmeng >/dev/null && echo ok`, then `ddolmeng transcribe <a short voice file>`.

## 7. KakaoTalk

Details: `references/kakao.md`.

- Installs: lazykatok from the fork `github.com/floweredao/lazykatok` (main, it carries the send fixes), built with `cargo build --release` in `~/src/lazykatok`, run through the `~/.local/bin/lazykatok` wrapper; `~/.ddolmeng/kakao-filter.config.json`; the filter and sender are `ddolmeng kakao-filter` and `ddolmeng kakao-send`.
- **owner** KakaoTalk desktop installed and logged in (keep it in Login Items). The Jev classifier key: `DDOLMENG_JEV_API_KEY`, or the Keychain item named by `keychain_service` / `keychain_account` in `~/.ddolmeng/kakao-filter.config.json` (default `jev-api-key` / `ddolmeng`: `security add-generic-password -s jev-api-key -a ddolmeng -w`); allow the first access once. Fill the filter config with your own ids (`self_chat_ids`, `bot_sender_ids`, `owner_sender_ids`), `owner_name` and `business_keywords` (`references/kakao.md`). Accessibility and Automation for herdr (section 2).
- Verify: `lazykatok sync --source macos`, then one `ddolmeng kakao-send --chat <your self-chat id> --text test` and see it in `lazykatok transcript`.

## 8. Mail (zele)

- Installs: zele (`npm install -g zele@0.10.0`). Read-only by default: never `mail send`, `trash`, `archive`, `spam`, `mark` or `star` unless asked.
- **owner** Gmail: `zele login --method google`, open the printed URL in the browser and approve. Any IMAP provider: turn IMAP on in its web settings, create an app password if it uses 2-step sign-in, keep a copy in a Keychain item of your choice, then `zele login imap --email <address> --imap-user <user> --imap-host <imap host> --imap-port 993 --password "$(security find-generic-password -s <keychain item> -w)"`.
- Verify: `zele whoami` shows both accounts `Authenticated`; `zele mail list --account <address> --limit 5`.

## 9. Apple apps (Reminders, Calendar, Notes, Contacts)

- Installs: nothing extra. CRUD runs through `osascript` (`tell application "Reminders" to make new reminder ...`, the same for Calendar events, Notes and Contacts; delete only what the agent created or the owner asked to delete). `ddolmeng apple-watch` prints `APPLE_EVENT reminder_due|reminder_overdue|event_soon|note_new|note_changed` lines (section 5) and reads Notes read-only from `NoteStore.sqlite`.
- **owner** Automation for herdr: Reminders, Calendar, Notes, Contacts; Full Disk Access for herdr (Notes database). Error -1743 means automation was denied.
- Verify: `osascript -e 'tell application "Reminders" to count lists'` (and `Calendar` `count calendars`, `Notes` `count notes`, `Contacts` `count people`); `ddolmeng apple-watch --once`.

## Optional tools (10-16): ask the owner first

From here on every tool is optional. `install.sh` asks yes/no for each one before installing it, and an agent setting up by hand must ask the owner the same way: name the tool, what it is for, and what the owner will have to do, then wait. No answer means skip. `doctor.sh` prints `skipped` for the ones not chosen.

## 10. iPhone control (iPhone-use, optional)

- Installs: `github.com/zhongerxin/iPhone-use` cloned to `~/src/iPhone-use` at commit `3ce9c08`, and the `iphone_use` MCP server in `~/.omo/agent/mcp.json` (python3 `server/iphone_use.py`, analytics off, `DEVELOPER_DIR` set to Xcode because `xcode-select` usually points at the command line tools). New MCP tools load only in a new omo session.
- **owner** iPhone on USB, trusted, unlocked, Developer Mode on, Settings > Developer > Enable UI Automation on. Xcode > Settings > Apple Accounts signed in with the owner's Apple ID (free Personal Team).
- First run, from an omo session: `pua_setup(action="build")`, then `pua_setup(action="start")`, then `pua_ready(recover=true)` must return `ready=true`.
- **WDA signing renewal:** a free team signs WebDriverAgent for 7 days. Before it expires, plug in and unlock the phone and run `pua_setup(action="build")` again, then `start` and `pua_ready`. After any reboot or unplug only `start` is needed while signing is valid. If signing fails, the owner signs in to Xcode's Apple Accounts again.
- Verify: `pua_ready(recover=true)` gives `ready=true`; doctor.sh prints the signing expiry from the newest provisioning profile (`security cms -D -i <profile> | plutil -extract ExpirationDate raw -`).

## 11. Browser (Aside, optional)

- Installs: the Aside CLI (`curl -fsSL https://releases.aside.com/install.sh | bash`, update with `aside update`) and the `aside` MCP server in `mcp.json` (`aside mcp`), which gives every new session `mcp_aside_repl`, `mcp_aside_exec`, `mcp_aside_browser_profiles` and `mcp_aside_memory_search`.
- **owner** Install Aside.app, sign in, keep it in Login Items, and sign the CLI in (`aside login`, confirm the code in Settings > Account > Devices). Profiles: lanes use the default profile; add another profile in Aside when lanes need a second account, and pick it with `--profile <id>` (ids from `aside host profiles`). Passkeys, 2FA and password prompts are the owner's to answer on screen; never type them into chat or logs.
- Verify: `aside account status` shows `signed in`; `aside host profiles` lists the profiles; `aside repl "console.log(1)"`.

## 12. Computer use (optional)

- Installs: nothing; a yes makes `doctor.sh` run the full `permcheck.sh` every time.
- **owner** On top of section 2, turn on herdr in: Screen & System Audio Recording and Input Monitoring (after a herdr server restart, the owner decides when), Camera, Automation for Ghostty and Aside, and Developer Tools (add herdr by hand; there is no prompt). For runs outside herdr, also add `~/.bun/bin/bun`, `~/.local/bin/omo` and `~/src/lazykatok/target/release/lazykatok` in Accessibility, Screen Recording and Full Disk Access.
- Verify: `~/.ddolmeng/permcheck.sh` prints no `MISSING` line. Developer Tools cannot be read; check it by eye.

## 13. Publishing pages (wrangler, Cloudflare Pages, optional)

- Installs: wrangler (`npm install -g wrangler@4.153.0`). No `wrangler login`; the token comes from the Keychain.
- **owner** A Cloudflare API token with Pages edit rights and the account id, in Keychain service `ddolmeng-cloudflare`, accounts `api-token` and `account-id`.
- Use: `export CLOUDFLARE_API_TOKEN="$(security find-generic-password -s ddolmeng-cloudflare -a api-token -w)" CLOUDFLARE_ACCOUNT_ID="$(security find-generic-password -s ddolmeng-cloudflare -a account-id -w)"`, then `wrangler pages deploy <dir> --project-name <project> --branch main`. Never echo the values.
- Verify: with those two variables set, `wrangler whoami` and `wrangler pages project list`.

## 14. Tailscale (optional)

- Installs: Tailscale.app (`brew install --cask tailscale-app`).
- **owner** Log in, keep it in Login Items, and check the machine name: a reinstalled Mac often comes back as `<name>-1`, so rename it in the admin console or update every place that uses it.
- Verify: `tailscale status --self`.

## 15. Cloud Linux VMs (instabox, optional)

- Installs: instabox (`curl -fsSL https://api.instabox.sh/install.sh | sh`). For research and build offload; it cannot build Mac apps. Do not create, delete or resize machines, or spend money, without asking the owner.
- **owner** `instabox login --provider google --no-browser`, open the URL in Aside, enter the code.
- Verify: `instabox ls`.

## 16. Shared skills (optional)

- Installs: the k-skill bundle (`npx --yes skills add NomaDamas/k-skill --all -g`, update with `npx -y @nomadamas/k-skill@0 update`), visual-learning (`git clone https://github.com/changeroa/visual-learning ~/.agents/skills/visual-learning`, then `bun install --frozen-lockfile && bun scripts/install-links.ts` in it), and stylegallery (`npm install -g stylegallery@0.1.19 && stylegallery setup`, which adds the `stylegallery-search` skill and the `stylegallery` MCP server).
- **owner** Some k-skills need their own keys; `npx -y @nomadamas/k-skill@0 instruct k-skill-setup` lists them.
- Verify: `ls ~/.agents/skills/{k-skill-setup,visual-learning,stylegallery-search}`, `npx --yes skills check`, `stylegallery search "sticky header" --limit 1`.

## Secrets (names only)

No value is ever written into the config, the repo, a log or a message. Where each one lives:

| What | Where (name) | Used by |
|---|---|---|
| Discord bot token | env `DDOLMENG_DISCORD_TOKEN`, else agent-messenger's `~/.config/agent-messenger/discordbot-credentials.json` | `ddolmeng inbound/send/thread/react discord` |
| Soniox speech-to-text key | env `SONIOX_API_KEY`, else Keychain service `soniox-api-key`, account `ddolmeng` (`SONIOX_KEYCHAIN_SERVICE` / `SONIOX_KEYCHAIN_ACCOUNT`) | `~/.ddolmeng/soniox-stt.ts` (`hooks.transcribe`) |
| KakaoTalk classifier key (Jev) | env `DDOLMENG_JEV_API_KEY`, else Keychain `keychain_service` / `keychain_account` from the filter config (default `jev-api-key` / `ddolmeng`) | `ddolmeng kakao-filter` |
| Gmail | zele's own OAuth store (`zele login --method google`) | mail lookups |
| IMAP mail | zele's store (an app password); optional copy in a Keychain item you name | mail lookups |
| Cloudflare | Keychain service `ddolmeng-cloudflare`, accounts `api-token`, `account-id` | wrangler |
| GitHub | gh's keyring (`gh auth login`) | every repo, Done signals |
| Aside, instabox, Tailscale, omo providers | each tool's own login store | sections 3, 11, 14, 15 |
| Apple ID (WDA signing) | Xcode > Settings > Apple Accounts | iPhone-use |
| Slack / Telegram (only if used) | env `DDOLMENG_SLACK_TOKEN`, `DDOLMENG_SLACK_COOKIE`, `DDOLMENG_TELEGRAM_TOKEN` | `ddolmeng send`, inbound |

The first read of each Keychain item from a launchd job or a new binary raises "allow access"; the owner clicks Always Allow once.

## Last check, then first look around

1. `~/.ddolmeng/doctor.sh` prints no `MISSING` line; optional tools the owner did not choose print `skipped`.
2. Tell the lead "Ddolmeng mode". It arms the monitors in section 5, greets the owner through the bot, and adopts nothing until lanes exist.
3. Point omo's memory at the lead's memory repo before the first real request, so the owner's rules (tone, delegation, threads, parked lanes) are there.
4. Once the bot is live, explore the machine: running coding-agent sessions, the tools in use, recent logs. Write what you find into memory, and adopt any running lanes with `ddolmeng adopt`.
