# KakaoTalk

`ddolmeng kakao-filter` reads lazykatok JSONL from stdin, audits every line before deciding, and prints only notifications that need the owner's attention. Each output is `KAKAO_WAKE ` followed by one JSON object; embedded newlines are escaped.

## Install

Build the owner's fork, branch `main`, rather than the upstream release:

```sh
git clone --branch main https://github.com/floweredao/lazykatok.git ~/src/lazykatok
cd ~/src/lazykatok
cargo build --release
mkdir -p ~/.local/bin
```

Create `~/.local/bin/lazykatok` with this content, then run `chmod +x ~/.local/bin/lazykatok` and put `~/.local/bin` on `PATH`:

```sh
#!/bin/sh
exec "$HOME/src/lazykatok/target/release/lazykatok" "$@"
```

On macOS, keep KakaoTalk running and logged in. Grant Accessibility access to the terminal app running lazykatok in System Settings > Privacy & Security > Accessibility.

Copy `references/kakao-filter.config.json (`install.sh` copies it if missing)` to `~/.ddolmeng/kakao-filter.config.json`. It preserves the owner's bot and owner sender IDs. Set `delegated_chats` and `priority_chats` to the chat IDs the owner delegates; configuration is read at startup.

## Watch

Run this as a persistent monitor:

```sh
set -o pipefail; lazykatok watch --source macos --format jsonl | ddolmeng kakao-filter
```

Set the monitor's output filter to `^KAKAO_WAKE ` and `wakes_per_hour` to `360`. Run one filter per audit DB. Stop the old inbound watcher before replacing it.

## Decision order

Every input is first committed to SQLite. Lifecycle events are quiet; malformed JSON or unknown schemas wake conservatively. For valid messages, the first matching rule wins:

1. Bot sender IDs are quiet, including echoes in self-chat.
2. Human messages in the owner's self-chat (`483246724405028`) always wake.
3. Assistant name calls, priority rooms, then delegated rooms wake.
4. Replies to relevant messages, attachments after a recent explicit request or bot reply, then follow-up questions from the requester wake.
5. Urgent actions and business context wake.
6. Ads and routine service notifications are quiet; other human direct messages wake.
7. Group reactions without active context are quiet.
8. Oversized or instruction-injection content wakes conservatively. Remaining messages go to Jev; excess model traffic wakes instead of queueing.

Jev uses `jev-1.14.0` at `https://api.typesafe.ai/v1/systemone`. It scores called, addressed, continuation, and responsibility separately; any YES probability at least `0.35` wakes. Context is limited to the same account and room: 12 prior messages, plus up to 6 relevant messages within 45 minutes, with context text capped at 300 characters each. Bot messages and explicit name calls establish relevance; prior model guesses do not.

At most two model calls run concurrently; fast rules do not wait behind them. The default HTTP and separate Keychain-read timeout is 1,800 ms. Keychain, HTTP, timeout, response-validation, and backpressure failures wake rather than silently dropping work. The Keychain service is `com.speech2text.credentials`, account `jev`; grant macOS access when prompted. No key values belong in config, logs, or command arguments.

## Audit and recovery

The default DB is `~/.ddolmeng/state/kakao-filter/audit.sqlite3`; `DDOLMENG_STATE_DIR` changes the state root, with `kakao-filter/audit.sqlite3` below it. `--db PATH` overrides the DB; `--config PATH` overrides the config.

```sh
ddolmeng kakao-filter --export-audit
ddolmeng kakao-filter --db /path/to/audit.sqlite3 --export-audit
```

Export prints every audit row as JSONL, including raw input. Keep exports private. The DB uses WAL, FULL synchronous writes, and mode `0600`. On restart, pending receipts and decided wakes not marked delivered wake again. Duplicates are possible; downstream monitor receipt is not transactionally guaranteed.

For deliberate reprocessing, use `--replay /path/to/input.jsonl --db /path/to/separate.sqlite3`; replay is sequential. Keep evaluation databases separate from production. The lazykatok archive and audit DB are recovery sources.

Raw input and message bodies are retained indefinitely; there is no automatic pruning. Set an explicit retention policy and watch disk usage. Context limits apply only to model requests, not stored history.

## Reliable send

```sh
ddolmeng kakao-send --chat ID --text T
```

The helper runs `lazykatok send --chat ID --accept-use-policy --text T` once, with text as one argv argument. It returns parsed JSON only when `sent:true`; otherwise it throws with stderr and stdout. Check `sent:true`, then verify delivery with `lazykatok sync --source macos` and `lazykatok transcript --chat ID --out DIR`.

Never retry blindly after a failure or uncertain delivery. If the error says "compose box kept text other than this message", inspect that room, click into its input box, and clear the leftover draft before a deliberate retry. Do not send the other draft. Without `--accept-use-policy`, lazykatok refuses to send.
