**English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

<p align="center">
  <img src="skills/ddolmeng-mode/assets/ddolmeng-avatar.png" alt="Ddolmeng" width="120">
</p>

# omo-ddolmeng-mode-experimental

Ddolmeng mode turns one coding-agent session into an always-on messenger agent. You talk to a single bot on Telegram or Discord. The Ddolmeng hands each job to its own agent session in a herdr tab, keeps track of every session it started, and only closes one after the work is actually done: the PR merged, the issue closed, the version published.

It ships as a skill (`skills/ddolmeng-mode/SKILL.md` plus references) and a small bun + TypeScript CLI called `ddolmeng`. Experimental: expect rough edges.

## Install

```sh
gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh   # private repo: gh auth login first
```

This clones the repo to `~/.ddolmeng/src`, links the skill into `~/.agents/skills/ddolmeng-mode`, puts `ddolmeng` on your PATH with `bun link`, and copies an example config to `~/.ddolmeng/config.json`. Set `SKILLS_DIR` if your agent loads skills from somewhere else.

Then open your agent inside herdr and say "Ddolmeng mode".

## Quick start

1. Run the install above. It writes `~/.ddolmeng/config.json` from the example, and every step below edits that file.
2. Start your agent in the herdr pane the Ddolmeng will live in, and set `leadPane` to what `herdr pane current` prints there. Lane reports come back to that pane.
3. Give the bot its token through the environment: `DDOLMENG_DISCORD_TOKEN`, `DDOLMENG_TELEGRAM_TOKEN` or `DDOLMENG_SLACK_TOKEN`. On Discord, also fill the `discord` block (`ownerId`, `guildId`, `dmChannelId`, all empty by default) and turn on your bot's Message Content intent.
4. Set `defaultCwd` to the repo lanes should work in, and `hooks.threadReply` to your messenger CLI as an argv list, so a lane can post its own progress.
5. Tell the agent "Ddolmeng mode". It asks what to call itself, greets you through the bot, and arms its monitors.
6. Message the bot and ask for something small. `ddolmeng can-launch` says whether the host has room for a lane, and `ddolmeng sync` shows what it is tracking.

The long form, tool by tool with a verify command for each, is in [`references/setup.md`](skills/ddolmeng-mode/references/setup.md).

## Requirements

- [bun](https://bun.sh) 1.3 or newer, and git
- [herdr](https://herdr.dev), the terminal multiplexer the lanes run in
- a coding agent that loads skills (built for [OmO](https://github.com/code-yeongyu/oh-my-openagent); the agent command is configurable)
- `gh` (the GitHub CLI) for checking merged PRs and closed issues; `npm` for published versions
- [agent-messenger](https://github.com/agent-messenger/agent-messenger) for the bot itself

macOS gets the full host guard. On Linux, load and disk work, and memory and swap read as unknown.

## Naming your Ddolmeng

The first thing a Ddolmeng does is ask you what it should be called. "Ddolmeng" is fine. So is a name that ends in Ddolmeng, like ShipDdolmeng or WorkDdolmeng, which helps when you run more than one. It uses that name for the bot, for how it signs off, and for the mode, so next time "ShipDdolmeng mode" is all you have to say.

## Using Slack

If you pick Slack, the Ddolmeng asks one more question and waits for your answer:

- **User token**: it acts as a real member of your workspace. That takes a paid seat, which you pay for. It reads everything that member can see and can keep a green online dot.
- **Bot token**: it's a Slack app. There's no seat cost, but it only sees channels it's invited to, within the scopes you gave the app.

## How the Ddolmeng writes

It talks the way you do. If you write short, casual and lowercase, it answers short, casual and lowercase. It uses no emojis, in any language. When a reply has several parts, it sends a few short messages instead of one long block, each sent as soon as it's ready, with no artificial pauses. A single status that keeps changing is the exception: that stays one message, edited in place.

## Configuration

Everything lives in `~/.ddolmeng/config.json`, and every field is optional. The ones you will want to set:

| Field | What it is |
|---|---|
| `leadPane` | your Ddolmeng's own herdr pane (`herdr pane current`). Lanes report here. |
| `laneWorkspace` | the herdr workspace new lane tabs open in |
| `defaultCwd` | where lanes start, and the repo whose worktrees they own |
| `agentCommand` | how to start an agent, as an argv list with `{model}` and `{prompt}` |
| `hooks.threadReply`, `hooks.threadDone` | your messenger CLI, as argv lists with `{thread}` and `{text}`, so lanes can post progress and be marked done |

The rest (timings, thresholds, heavy-slot count) has sensible defaults. The full table is in [`references/scripts.md`](skills/ddolmeng-mode/references/scripts.md). `DDOLMENG_CONFIG`, `DDOLMENG_STATE_DIR` and `DDOLMENG_LEAD_PANE` override the file.

Nothing secret and nothing specific to one machine goes in the config file. Those come from the environment, or on macOS from the Keychain by name: `DDOLMENG_DISCORD_TOKEN`, `DDOLMENG_TELEGRAM_TOKEN`, `DDOLMENG_SLACK_TOKEN` (with `DDOLMENG_SLACK_COOKIE` for a user token), `SONIOX_API_KEY` for voice notes, `DDOLMENG_JEV_API_KEY` for the KakaoTalk filter, and `DDOLMENG_GIT_NAME` / `DDOLMENG_GIT_EMAIL` if you want the installer to set a commit identity when git has none.

The KakaoTalk filter keeps its own file, `~/.ddolmeng/kakao-filter.config.json`, also optional in every key: your self-chat ids, the sender ids the bot posts as, your own sender ids, delegated and priority rooms, your name, your business keywords, and which Keychain item holds the classifier key. The table is in [`references/kakao.md`](skills/ddolmeng-mode/references/kakao.md).

## Onboarding

On first setup, before it reads anything of yours, the Ddolmeng asks whether it may learn how you work: your tools, what you're working on and why, who you and your company are. Only if you say yes does it look at your tools, one at a time. For each one it says which integration it would use and what that reads, for example a CLI that reads Gmail and Calendar so it can watch your schedule, and asks before it touches it. Tools you decline are skipped and remembered.

Everything is read-only. It writes what it learns to memory as it goes and ends with a short summary of what it knows and what's still missing. The full process is in [`references/onboarding.md`](skills/ddolmeng-mode/references/onboarding.md).

## Routing a request

The Ddolmeng decides on its own how to handle each message.

- Questions, status checks, lookups and small edits get answered directly, with no new session.
- Code that ends in a PR, multi-step work, and anything long or parallel gets a lane. If an idle lane already owns that repo, the work goes there instead.
- When the host is short on memory, disk or panes (`ddolmeng can-launch` says HOLD), nothing new opens. The work is queued and the Ddolmeng tells you why.
- New work gets a new thread. A follow-up goes back to its original thread, reopening the old session if its lane was closed. A quick question is answered where you asked it.

## The session registry

Every lane gets one JSON file under `~/.ddolmeng/state/lanes/`. It maps the messenger thread to the herdr pane, the pane to the agent's own session id, and records a status: `working`, `done-claimed`, `verified-done`, `not-done` or `closed`. Each change is kept in a history.

`ddolmeng sync` compares that against the panes that are actually running and tells you what drifted: a pane that went away, a session id that changed, a lane with no way to prove it's finished. It never deletes anything. Add `--write` and it saves the session ids it found.

## The 5-minute done flow

A lane says it's finished:

```sh
ddolmeng claim-done fix-login --evidence "merged acme/app#412 (a1b2c3d)"
```

The Ddolmeng sees `LANE_DONE_CLAIMED`, and the lane is told it closes in five minutes. You can push back in that window:

```sh
ddolmeng object-done fix-login --reason "the changelog entry is missing"
```

The reason goes straight to the lane, which keeps working and claims again later. If nobody objects, `ddolmeng watch` closes the lane once the window is up. Before it does, it reads every `Done =` signal live again, and it refuses if a worktree still has commits that never reached a remote or uncommitted tracked changes. Either one turns the claim back into not-done, with the reason. Restarting the watcher doesn't reset the clock.

### What counts as done

A lane's `Done =` line lists signals the watcher can check for itself:
- a PR merged;
- an issue closed;
- a package version published;
- for work that never ends in a PR (a local setup, a QA pass, a running service): a command that exits 0, a file with the expected hash or JSON field, or a URL that answers with the expected status and body.

```
Done = command ["bun","test"] stdout~" 0 fail"; file qa/report.json json:.passed=true; url http://localhost:3000/health body~"ready"
```

The watcher runs each check itself when it closes the lane, with no shell, and never takes the lane's word for it. A signal it can't parse is refused when the lane is launched. The full syntax is in [`references/sessions.md`](skills/ddolmeng-mode/references/sessions.md).

## Commands

| Command | What it does |
|---|---|
| `ddolmeng launch <key> ...` | write the lane footer into the brief, open a tab, start the agent, check for startup errors |
| `ddolmeng adopt <key> --pane ID ...` | register a lane that's already running |
| `ddolmeng sync [--write]` | registry against live panes, plus drift |
| `ddolmeng claim-done` / `object-done` / `close` | the done flow |
| `ddolmeng watch` | the auto-close watcher; run it as a persistent monitor |
| `ddolmeng freshness [--loop MIN]` | nudge lanes that went quiet, then post their last report to their thread |
| `ddolmeng dead-panes [--loop MIN]` | report agent panes that stopped |
| `ddolmeng guard [--loop MIN]` | alert on load, memory, disk and pane count |
| `ddolmeng heavy <label> -- <cmd>` | run a build or test suite only when a slot is free and load is low |

Text sent to a pane always goes as one argument, never through a shell string, and the CLI checks that Enter actually landed.

## Utilities

The CLI also carries the messenger pieces a Ddolmeng needs. You can import them as typed modules from `scripts/src/messenger/`.

| Command | What it does |
|---|---|
| `ddolmeng send slack\|telegram\|discord --to T --text X [--thread ID] [--edit ID]` | post or edit a message; rate limits are retried, and text containing `$(` is refused |
| `ddolmeng presence slack\|discord` | keep the account shown online (a Discord bot on the gateway, or a Slack user account through a web-client socket tickled every minute) |
| `ddolmeng transcribe <file>` | turn a voice note into text through your `hooks.transcribe` command |
| `ddolmeng can-launch` | tell whether there's room for another lane |
| `ddolmeng inbound slack [--loop MIN]` | catch everything addressed to the Ddolmeng on Slack: unread replies from the Threads view, new replies in any thread it posted in (even untagged ones), and DMs or channels with unread mentions |

The modules also cover a few things that have no command:
- Telegram: `sendMessageDraft` streaming that starts at "Thinking…", forum topics, and HTML tables.
- Discord: threads you can start, rename and archive.
- Slack: file uploads.
- `typingWhile`, which shows the typing indicator while a piece of work runs.

Every message the Ddolmeng posts on Slack records its thread, whichever helper sent it. A reply under a root it posted with a raw API call still reaches it, which is the case a plain message-event listener misses.

Tokens come from `DDOLMENG_SLACK_TOKEN` (with `DDOLMENG_SLACK_COOKIE` for a user token), `DDOLMENG_TELEGRAM_TOKEN` and `DDOLMENG_DISCORD_TOKEN`.

## Troubleshooting

| What you see | Why, and what to do |
|---|---|
| `ddolmeng: command not found` | `bun link` did not reach your PATH. Run `bun link` in `skills/ddolmeng-mode/scripts` and put `~/.bun/bin` on PATH. |
| Your agent does not know the skill | It loads skills from another folder. Rerun the install with `SKILLS_DIR=<that folder>`. |
| `install.sh` ends with "Still to do" lines | Each line is a step it could not take for you. Do them and run it again; it never overwrites a file or restarts a running service. |
| `ddolmeng sync` finds no panes | It is talking to a different herdr server. Check `herdr status server`, and `HERDR_SOCKET_PATH` if you set it. |
| Discord inbound stops with a 4014 close | The Message Content intent is off. Turn it on in the Developer Portal, under Bot. |
| The bot stays silent | No token in the environment, or `ownerId` / `dmChannelId` are still empty. |
| A lane never closes | Its `Done =` signals cannot be proved. `ddolmeng watch` prints the refusal; run each signal by hand to see which one fails. |
| Voice notes arrive as `[voice]` with no text | No speech-to-text key. Set `SONIOX_API_KEY`, or add the Keychain item `soniox-api-key` / `ddolmeng`. |
| The KakaoTalk filter wakes on everything | It wakes rather than drop work it cannot classify. Check the classifier key (`DDOLMENG_JEV_API_KEY`, or the Keychain item named in `kakao-filter.config.json`). |
| It wakes on nothing you expect | The filter config is empty by design. Fill `self_chat_ids`, `bot_sender_ids` and `owner_sender_ids` with your own ids. |

## Tests

CI runs on every pull request and every push to `main`: the test suite, the typecheck, and a syntax check of the shipped shell scripts ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). The same thing locally:

```sh
cd skills/ddolmeng-mode/scripts
bun install
bun test           # behaviour tests against fake herdr, git and gh
bunx tsc --noEmit  # typecheck
```

The tests never touch a real pane, repo or GitHub.

## Contributing

Issue first, then a `<type>/<issue>-<slug>` branch, then a PR with the commands you ran and what they printed. The details are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT

## Migrate from OmOMeow

If you set up the older OmOMeow mode from the gist, your bot keeps working. Four changes turn it into a Ddolmeng.

1. **Pick a Ddolmeng name.** "Ddolmeng" on its own, or one that ends in Ddolmeng, like ShipDdolmeng or WorkDdolmeng. Tell your agent: "From now on your name is ShipDdolmeng and this is ShipDdolmeng mode." From then on, "ShipDdolmeng mode" is the keyword that turns it on, in place of "OmOMeow mode".
2. **Rename the bot and change its picture.**
   - Telegram: open @BotFather, send `/setname`, pick the bot and send the new name. Then send `/setuserpic`, pick the bot and send the new image. The default Ddolmeng picture is [`skills/ddolmeng-mode/assets/ddolmeng-avatar.png`](skills/ddolmeng-mode/assets/ddolmeng-avatar.png); use any image you like. A bot's name and picture can only be changed through BotFather.
   - Discord: in the Developer Portal, open your application. On the **Bot** page change the username and the icon, and on **General Information** change the app name and icon as well (the same default picture works), then save.
3. **Install this repo** with the one-line install above, and tell your agent "ShipDdolmeng mode". It picks up the skill and the `ddolmeng` CLI in place of the old pasted prompt.
4. **Run onboarding** if your OmOMeow never did. Just say "run onboarding".

Your existing threads, topics and memory stay as they are.
