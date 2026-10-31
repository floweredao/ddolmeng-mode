# Scripts

`scripts/` is a bun + TypeScript package with one CLI, `ddolmeng`. Every external command runs as an argv array; nothing builds a shell string.

## Install and test

```sh
cd skills/ddolmeng-mode/scripts
bun install          # dev dependencies only (types, tsc)
bun link             # puts `ddolmeng` on your PATH
bun test             # behavior tests with fake herdr/git/gh; nothing real is touched
bunx tsc --noEmit    # typecheck
```

Needs: bun 1.3+, herdr, git, and the GitHub CLI (`gh`) for `merged`/`closed` signals (npm for `published`). The `command`, `file` and `url` signals need nothing extra. The full list of signal kinds is in `sessions.md`. The host guard reads `sysctl`, `memory_pressure` and `df` on macOS; on Linux it reads `/proc/loadavg` and `df`, and memory and swap read as unknown.

## Configuration

`~/.ddolmeng/config.json` (or the path in `DDOLMENG_CONFIG`). Every field is optional; see `config.example.json`. `DDOLMENG_STATE_DIR` and `DDOLMENG_LEAD_PANE` override the file.

| Field | Default | Used by |
|---|---|---|
| `stateDir` | `~/.ddolmeng/state` | registry, heavy slots |
| `laneWorkspace` | current workspace | `launch` |
| `workspaces` | all | `sync`, `dead-panes` |
| `ignorePanes`, `leadPane` | none | panes the sweeps skip; `leadPane` is also where lanes report |
| `leadSession`, `leadCwd`, `resumeThread` | none, home, none | `~/.ddolmeng/lead-resume.sh` after login: the lead's omo session id, where it starts, and the thread for its status lines (empty = none) |
| `defaultCwd` | home | where lanes start, and the repo whose worktrees they own |
| `agentCommand`, `defaultModel`, `launchKeywords` | `omo {prompt}`, no model | `launch`; `--model M` fills `{model}`, or is added as `--model M` before the prompt when the template has none |
| `sessionsDir` | `~/.omo/agent/sessions` | session-id lookup |
| `nudgeAfterMin`, `postAfterMin` | 15, 20 | `freshness` |
| `closeAfterMin` | 5 | `watch` |
| `heavySlots`, `heavyMaxLoad` | 1, 80 | `heavy` |
| `deadPanePatterns` | `has stopped`, `no suitable jobs` | `dead-panes` |
| `guard` | load 150/80, 20% memory, 50 GB disk, 20 panes | `guard` |
| `hooks.threadReply`, `hooks.threadDone` | none | `freshness`, `close` |
| `hooks.transcribe` | none | `transcribe` (argv with `{file}`, prints the text) |
| `discord.ownerId`, `discord.guildId`, `discord.dmChannelId`, `discord.catchupMs` | none, 120000 | `inbound discord`, `send --reply-latest`, `thread discord` |

Secrets never live in the config. The Discord bot token comes from `DDOLMENG_DISCORD_TOKEN` or agent-messenger's login file; the KakaoTalk classifier key comes from the Keychain (`references/kakao.md`).

Hooks are argv templates for your messenger CLI. `{thread}`, `{text}` and `{key}` are filled into each argument separately, so the text stays one argument whatever it contains.

## Library modules

The CLI is a thin layer over typed modules you can import in your own scripts:

| Module | What it gives you |
|---|---|
| `src/messenger/slack.ts` | `Slack`: post, edit, thread replies, file upload (upload URL + complete), presence; 429 backoff |
| `src/messenger/telegram.ts` | `Telegram`: send, edit, typing, `sendMessageDraft` streaming with a `Thinking…` start, forum topics (create, rename, close, reopen), HTML tables |
| `src/messenger/discord.ts` | `Discord`: send without pings (optionally as a reply), edit, typing, recent messages, latest message from a user, eyes reaction add/remove, threads (start from a message, create in a channel with members, rename, archive); gateway presence |
| `src/messenger/discord-gateway.ts` | `startInbound`: one gateway socket with heartbeat-ACK zombie detection, op 1/7/9 and close handling, REST catch-up on READY and every `catchupMs`, `INBOUND` lines |
| `src/kakao/filter.ts`, `src/kakao/send.ts` | the KakaoTalk wake filter (`main`) and `kakaoSend` (one send, checked `sent:true`) |
| `src/apple-watch.ts` | `appleWatch`: Reminders, Calendar and Notes events (macOS) |
| `src/messenger/typing.ts` | `typingWhile`: show typing while a piece of work runs, stop when it ends |
| `src/messenger/voice.ts` | `transcribe`: voice note to text through your hook |
| `src/messenger/thread-ledger.ts` | `ThreadLedger`: every thread the Ddolmeng posts in, persisted; given to `Slack`, it records each `chat.postMessage` (also raw `call`s) |
| `src/messenger/slack-inbound.ts` | `pollSlackInbound`: threads view, the ledger's threads and unread counts, deduplicated, own messages filtered |
| `src/messenger/slack-presence.ts` | `slackPresence`: hold a user account active |
| `src/routing.ts` | `canLaunch`, `idleLaneFor`: the routing checks |

Every module takes its HTTP, clock and timers as arguments. That is how the tests run without the network.

## Commands

### `ddolmeng launch <key> --title T --brief FILE --done "..." [--thread REF] [--model M] [--cwd DIR]`
Opens a lane: appends the footer to the brief, opens a tab, starts the agent, and checks the pane for startup errors after 20 seconds. Exit 3 on `STARTUP_ERROR`.

### `ddolmeng adopt <key> --pane ID --title T --brief FILE --done "..." [--thread REF]`
Registers a lane that is already running.

### `ddolmeng sync [--write]`
Prints `key | thread | pane | session | status` for every open lane and every unregistered agent pane, followed by drift. Read-only unless `--write`, which stores session ids.

### `ddolmeng claim-done [<key>] --evidence TEXT` / `ddolmeng object-done <key> --reason TEXT ...`
The two halves of the done flow. Both message the lane's pane through the same checked send as `tell`.

### `ddolmeng tell <key> --text TEXT`
Messages a lane once: only when its pane runs an agent in a state that takes input (not `blocked` or `unknown`) with an empty input line. A unique `[msg:<id>]` is appended, at most one extra Enter is pressed, nothing is resent. Prints `TOLD <key> <id>`, or `NOT_SENT <key> <id> <reason>` and exits 2. The id is stored in the lane's `lastMsg` for the ACK check in `freshness`.

### `ddolmeng close <key> [--note TEXT]`
Closes a lane now. Refuses (exit 2) unless every `Done =` signal reads back live and none of the lane's worktrees has uncommitted tracked changes or commits on no remote; each such worktree is named in a `REFUSED <key>: unpushed work in <path>` line and nothing is removed. On success it marks the thread done through `hooks.threadDone`, closes the tab, and removes each worktree with a plain `git worktree remove`, run in that worktree's own repository.

### `ddolmeng watch`
Runs forever. Every 30 seconds it prints each new claim once (`LANE_DONE_CLAIMED`). Claims older than `closeAfterMin` are settled: unpushed or uncommitted work and failing signals turn into objections (`LANE_NOT_DONE`); otherwise the lane is closed (`LANE_CLOSED`). The deadline lives in the registry, so a restart picks up where it left off.

### `ddolmeng freshness [--loop MIN]`
For working lanes that have gone quiet: a nudge in the pane after `nudgeAfterMin`, then the lane's last `[REPORT]` line posted to its thread after `postAfterMin`, with home paths and pane ids scrubbed. Each happens once per silence. It also checks the lane's last lead message: 3 minutes after it, a pane with no `ACK <id>` line gives `UNACKED <key> <id> ...` once, a refused send `NOT-SENT <key> <id> <reason>` once.

### `ddolmeng dead-panes [--loop MIN]`
Prints `DEAD_PANE <id>` once per hour for a pane whose last lines match `deadPanePatterns`.

### `ddolmeng guard [--loop MIN]`
Prints `HOST_GUARD ALERT <reasons>` when load, free memory, free disk or the pane count crosses its threshold, and `HOST_GUARD CLEAR` when it recovers. It also prints `COMPUTE_READY` / `COMPUTE_BUSY` as load crosses `loadOk`. Only changes are printed.

### `ddolmeng can-launch`
Prints `CAN_LAUNCH` and exits 0 when the host has room for another lane. Otherwise it prints `HOLD <reasons>` and exits 4. The reasons come from the guard's memory, disk and pane-count thresholds. CPU load alone never holds a launch, because it moves too fast to plan around.

### `ddolmeng send <slack|telegram|discord> --to TARGET --text TEXT [--thread ID] [--edit ID] [--reply-latest | --reply-to MSG]`
Posts a message, or edits one with `--edit`. Tokens come from `DDOLMENG_SLACK_TOKEN` (plus `DDOLMENG_SLACK_COOKIE` for a user token), `DDOLMENG_TELEGRAM_TOKEN` or `DDOLMENG_DISCORD_TOKEN` (Discord falls back to agent-messenger's login file). Text containing `$(` is refused, since it can only come from a shell string. Rate limits are retried with the server's wait time. A server error (5xx) on a send is retried once, since the server may already have posted the message; a Discord send carries a nonce, so Discord drops that repeat. Reads keep the full backoff, and other errors fail at once.
- **Discord:** `TARGET` may carry the `discord:` prefix. `--reply-latest` replies to `discord.ownerId`'s newest message in that channel (no ping), `--reply-to` to a given one. A literal `\n` becomes a newline.

### `ddolmeng thread discord --channel ID --name N`
Creates a public thread in the channel (archived after 7 idle days), adds `discord.ownerId` as a member, and prints the thread id.

### `ddolmeng react discord --channel ID --msg ID [--remove]`
Adds the eyes reaction, or removes it once the answer is out.

### `ddolmeng inbound discord [--dry]`
Runs forever: the gateway with intents GUILDS, GUILD_MESSAGES, DIRECT_MESSAGES and MESSAGE_CONTENT, online presence, and catch-up of the DM, the guild's text channels and active threads on every READY and every `catchupMs`, reading back in pages of 50 (at most 5 per channel) until a page reaches the last message it saw. Prints `PRESENCE_READY`, `PRESENCE_RECONNECT <reason>` (`reason=zombie` when a heartbeat went unacknowledged), `INBOUND ...` for each new owner message (eyes reaction added; voice notes transcribed through `hooks.transcribe` as `[voice] ...`), `INBOUND_ERROR ...`, and `GATEWAY_CATCHUP why=<why> channels=<n> recovered=<n> failed=<n> truncated=<n>` only when a sweep recovered, failed or truncated something (`truncated` counts channels with more unseen history than the page budget, whose older messages this sweep did not read). Every REST call has a 30-second deadline, so a request that is accepted and never answered prints `INBOUND_ERROR catchup ...` and the next sweep runs, instead of catch-up staying quiet for the life of the process. Seen ids persist in `<stateDir>/discord-seen.json`. `--dry` adds no reactions and needs `DDOLMENG_SEEN_FILE` pointing at another file. `DDOLMENG_GATEWAY_URL` and `DDOLMENG_CATCHUP_MS` override the gateway and sweep interval for tests.

### `ddolmeng kakao-filter [--db FILE] [--config FILE]` / `ddolmeng kakao-send --chat ID --text TEXT`
The KakaoTalk watcher's filter (stdin: `lazykatok watch --format jsonl`, stdout: `KAKAO_WAKE <json>`) and a single checked send. See `kakao.md`.

### `ddolmeng apple-watch [--once]`
Every 60 seconds, prints `APPLE_EVENT reminder_due|reminder_overdue|event_soon|note_new|note_changed | <title> | <detail>` once per item and state (`<stateDir>/apple-watch.json`). Reminders and Calendar go through `osascript` (macOS asks for automation permission once; error -1743 means it was denied), Notes through a read-only read of `NoteStore.sqlite`. The first run only records a notes baseline.

### `ddolmeng wait-until <ISO time>`
Returns at that time, sleeping in 20-second steps so a Mac waking from sleep is still on time. For scheduled posts that prepare early (`setup.md`, section 5).

### `ddolmeng presence <slack|discord>`
Keeps the account shown as online until stopped.
- **Discord:** the bot connects to the gateway and identifies as online. `inbound discord` already does this; run one or the other.
- **Slack, user token:** it opens one web-client-type socket and tickles it every minute. Slack shows a user active only while such a socket is open, and auto-aways an idle one after about 30 minutes.
- Run one instance per account. Two writers flip each other's presence.

### `ddolmeng inbound slack [--loop MIN]`
Prints `INBOUND <source> <channel> <thread> <ts> <user> <text>`. It reads from three places, each message once:
- `threads-view`: unread replies in threads the account follows (Slack's own Threads view);
- `own-thread`: new replies in any thread the Ddolmeng posted in, tagged or not;
- `unread`: DMs, group DMs and channels with unread mentions. Nothing here can mark them read, so one channel is reported when it turns unread and again when its mention count changes, not on every poll; reading it in Slack and leaving it unread again reports it once more.

The Ddolmeng's own messages and bot messages are skipped. Every message the Ddolmeng posts records its thread in `<stateDir>/slack-threads.json`, whichever helper sends it, so a guest's untagged reply under a root posted with a raw API call is still found.

### `ddolmeng transcribe <audio-file>`
Runs `hooks.transcribe` and prints the transcript. A failed or empty transcription is an error, never an empty message.

### `ddolmeng heavy <label> -- <command ...>`
Waits until load is under `heavyMaxLoad` and one of `heavySlots` is free, then runs the command and frees the slot when it exits. A slot held by a process that no longer exists (or a zombie) is taken over. Use it for full builds and test suites. Installs, focused tests and git do not need it.
