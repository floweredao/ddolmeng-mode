#!/usr/bin/env bun
import { parseArgs } from "node:util";

import { loadConfig } from "./config.ts";
import { deadPaneTick } from "./dead-panes.ts";
import { claimDone, closeLane, type FlowDeps, objectDone, tellLane, watchTick } from "./done-flow.ts";
import { freshnessTick } from "./freshness.ts";
import { acquireSlot, pidAlive, releaseSlot } from "./heavy-slot.ts";
import { guardTick, sampleHost } from "./host-guard.ts";
import { adoptLane, launchLane, LaunchError } from "./launch.ts";
import { Registry, statusOf } from "./registry.ts";
import { realClock, run } from "./run.ts";
import { syncRegistry } from "./sync.ts";
import { canLaunch } from "./routing.ts";
import { fetchHttp, MessengerError, UnsafeMessageError } from "./messenger/http.ts";
import { Slack } from "./messenger/slack.ts";
import { newInboundState, pollSlackInbound } from "./messenger/slack-inbound.ts";
import { ThreadLedger } from "./messenger/thread-ledger.ts";
import { slackPresence } from "./messenger/slack-presence.ts";
import { Telegram } from "./messenger/telegram.ts";
import { Discord, discordId, discordPresence } from "./messenger/discord.ts";
import { GATEWAY_URL, startInbound, type GatewayConn } from "./messenger/discord-gateway.ts";
import { kakaoSend } from "./kakao/send.ts";
import { appleWatch } from "./apple-watch.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { realTimers } from "./messenger/typing.ts";
import { transcribe, TranscriptionError } from "./messenger/voice.ts";

const USAGE = `ddolmeng <command> [options]

  launch <key> --title T --brief FILE --done "merged o/r#N; closed o/r#M" [--thread REF] [--model M] [--cwd DIR]
  adopt  <key> --pane ID --title T --brief FILE --done "..." [--thread REF]
  sync   [--write]                     registry vs live panes; read-only unless --write
  claim-done [<key>] --evidence TEXT  key defaults to the lane registered for $HERDR_PANE_ID
  object-done <key> --reason TEXT [--reason TEXT ...]
  tell   <key> --text TEXT             message a lane once, after checking its pane takes input; the lane answers ACK <id>
  close  <key> [--note TEXT]           close now (Done signals must read back live)
  watch                                long-running: emits LANE_* lines every 30 s
  freshness [--loop MIN]               nudge silent lanes, post their last report via hooks.threadReply
  dead-panes [--loop MIN]              print DEAD_PANE <id> for stopped agent panes
  guard [--loop MIN]                   host load, memory, disk and pane-count alerts
  heavy <label> -- <command ...>       run a heavy command when a slot is free and load is low
  can-launch                           exit 0 if the host has room for a new lane, else print why and exit 4
  send <slack|telegram|discord> --to TARGET --text TEXT [--thread ID] [--edit ID] [--reply-latest | --reply-to MSG]
                                       post or edit a message (tokens from DDOLMENG_SLACK_TOKEN, DDOLMENG_TELEGRAM_TOKEN, DDOLMENG_DISCORD_TOKEN);
                                       discord: --reply-latest replies to the owner's newest message there, a literal \n becomes a newline
  thread discord --channel ID --name N  create a public thread in a channel, add the owner, print its id
  react discord --channel ID --msg ID [--remove]  add (or remove) the eyes reaction
  presence <slack|discord>             keep the account shown as online until stopped
  transcribe <audio-file>              run hooks.transcribe and print the text
  inbound slack [--loop MIN]           print INBOUND lines: unread thread replies (threads view), replies in threads
                                       the Ddolmeng posted in (any helper), DMs and channels with unread mentions
  inbound discord [--dry]              gateway + REST catch-up: INBOUND/PRESENCE_* lines for the owner's messages
  kakao-filter [--db F] [--config F]   stdin filter for lazykatok watch jsonl: prints KAKAO_WAKE lines
  kakao-send --chat ID --text TEXT     send one KakaoTalk message through lazykatok (no retry)
  apple-watch [--once]                 APPLE_EVENT lines for due reminders, upcoming events, new or changed notes
  wait-until <ISO time>                return at that time (sleeps in 20 s steps, so a Mac waking from sleep is on time)`;

const die = (message: string, code = 1): never => {
  console.error(message);
  process.exit(code);
};

const config = await loadConfig();
const deps: FlowDeps = { run, clock: realClock, registry: new Registry(config.stateDir), config };
const [command = "", ...rest] = process.argv.slice(2);

// DDOLMENG_DISCORD_TOKEN, else the bot token agent-messenger stored at login (no token is kept in this repo).
const discordToken = async (): Promise<string> => {
  if (process.env.DDOLMENG_DISCORD_TOKEN) return process.env.DDOLMENG_DISCORD_TOKEN;
  const file = Bun.file(join(process.env.HOME ?? "", ".config", "agent-messenger", "discordbot-credentials.json"));
  if (await file.exists()) {
    const c = (await file.json()) as { current?: { bot_id?: string }; bots?: Record<string, { token?: string }> };
    const t = c.bots?.[c.current?.bot_id ?? ""]?.token;
    if (t) return t;
  }
  return die("no Discord bot token: set DDOLMENG_DISCORD_TOKEN or log in with agent-messenger (discordbot)");
};

const flags = parseArgs({
  args: rest,
  allowPositionals: true,
  strict: false,
  options: {
    title: { type: "string" }, brief: { type: "string" }, done: { type: "string" }, thread: { type: "string" },
    model: { type: "string" }, cwd: { type: "string" }, pane: { type: "string" }, evidence: { type: "string" },
    reason: { type: "string", multiple: true }, note: { type: "string" }, write: { type: "boolean" }, loop: { type: "string" },
    to: { type: "string" }, text: { type: "string" }, edit: { type: "string" },
    "reply-latest": { type: "boolean" }, "reply-to": { type: "string" }, channel: { type: "string" }, name: { type: "string" },
    msg: { type: "string" }, remove: { type: "boolean" }, dry: { type: "boolean" }, once: { type: "boolean" }, chat: { type: "string" },
  },
});
const opt = (name: string): string | undefined => {
  const v = flags.values[name];
  return typeof v === "string" ? v.trim() : undefined;
};
const need = (name: string): string => opt(name) || die(`--${name} is required`);
const key = flags.positionals[0];
const loopMin = Number(opt("loop") ?? 0);

const lane = async (k: string | undefined) => {
  const found = k ? await deps.registry.read(k) : await deps.registry.byPane(process.env.HERDR_PANE_ID ?? "");
  if (!found) return die(k ? `no registered lane "${k}"` : "no open lane is registered for this pane");
  if (statusOf(found) === "closed") return die(`lane ${found.key} is already closed`);
  return found;
};

const every = async (minutes: number, tick: () => Promise<void>): Promise<void> => {
  for (;;) {
    await tick().catch((e: unknown) => console.log(`WARN ${e instanceof Error ? e.message : String(e)}`.slice(0, 300)));
    if (minutes <= 0) return;
    await Bun.sleep(minutes * 60_000);
  }
};

try {
  switch (command) {
    case "launch": {
      const r = await launchLane(deps, { key: key ?? "", title: need("title"), brief: need("brief"), done: need("done"), thread: opt("thread"), model: opt("model"), cwd: opt("cwd") });
      console.log(`LAUNCHED ${r.lane.key} pane=${r.lane.pane} tab=${r.lane.tab ?? "?"}`);
      console.log(r.startup);
      process.exit(r.startup.startsWith("STARTUP_OK") ? 0 : 3);
    }
    case "adopt": {
      const l = await adoptLane(deps, { key: key ?? "", title: need("title"), brief: need("brief"), done: need("done"), thread: opt("thread"), pane: need("pane") });
      console.log(`ADOPTED ${l.key} pane=${l.pane} thread=${l.thread}`);
      break;
    }
    case "sync": {
      const r = await syncRegistry(deps, Boolean(flags.values.write));
      console.log("key | thread | pane | session | status");
      for (const row of [...r.rows, ...r.unregistered]) console.log([row.key, row.thread, row.pane, row.session, row.status].join(" | "));
      console.log(r.drift.length ? `DRIFT (${r.drift.length}):\n${r.drift.map((d) => `- ${d}`).join("\n")}` : "DRIFT none");
      console.log(flags.values.write ? "WROTE session ids" : "READ_ONLY");
      break;
    }
    case "claim-done":
      console.log(await claimDone(deps, await lane(key), need("evidence")));
      break;
    case "object-done": {
      const reasons = (flags.values.reason as string[] | undefined)?.map((r) => r.trim()).filter(Boolean) ?? [];
      if (!reasons.length) die("--reason is required");
      console.log(await objectDone(deps, await lane(key ?? die("object-done needs a lane key")), reasons));
      break;
    }
    case "tell": {
      const l = await lane(key ?? die("tell needs a lane key"));
      if (!l.pane) die(`lane ${l.key} has no pane`);
      const r = await tellLane(deps, l, need("text"));
      console.log(r.ok ? `TOLD ${l.key} ${r.id}` : `NOT_SENT ${l.key} ${r.id} ${r.reason ?? ""}`);
      process.exit(r.ok ? 0 : 2);
    }
    case "close": {
      const r = await closeLane(deps, await lane(key ?? die("close needs a lane key")), opt("note") ?? "closed by the lead");
      for (const line of r.lines) console.log(line);
      process.exit(r.closed ? 0 : 2);
    }
    case "watch":
      console.log("LANE_WATCH_READY");
      for (;;) {
        for (const line of await watchTick(deps).catch((e: unknown) => [`LANE_WATCH_WARN ${String(e).slice(0, 200)}`])) console.log(line);
        await Bun.sleep(30_000);
      }
    case "freshness":
      await every(loopMin, async () => {
        for (const a of await freshnessTick(deps, process.env.HOME ?? "")) console.log(`${a.kind.toUpperCase()} ${a.lane} ${a.detail}`);
      });
      break;
    case "dead-panes": {
      const seen = new Set<string>();
      await every(loopMin, async () => {
        for (const line of await deadPaneTick(run, config, seen, new Date().toISOString().slice(0, 13))) console.log(line);
      });
      break;
    }
    case "guard": {
      const state = { alerting: false };
      console.log("HOST_GUARD_READY");
      await every(loopMin, async () => {
        for (const line of guardTick(await sampleHost(run), config.guard, state)) console.log(line);
      });
      break;
    }
    case "heavy": {
      const sep = rest.indexOf("--");
      const label = rest[0];
      const cmd = sep >= 0 ? rest.slice(sep + 1) : [];
      if (!label || label === "--" || !cmd.length) die("usage: ddolmeng heavy <label> -- <command ...>");
      const load = async () => (await sampleHost(run)).load1;
      const slot = await acquireSlot({ dir: `${config.stateDir}/heavy`, slots: config.heavySlots, maxLoad: config.heavyMaxLoad, clock: realClock, load, alive: pidAlive, pid: process.pid }, label ?? "");
      try {
        const child = Bun.spawn(cmd, { stdout: "inherit", stderr: "inherit", stdin: "inherit" });
        process.exitCode = await child.exited;
      } finally {
        releaseSlot(slot);
      }
      break;
    }
    case "can-launch": {
      const v = canLaunch(await sampleHost(run), config.guard);
      console.log(v.ok ? "CAN_LAUNCH" : `HOLD ${v.reasons.join(" | ")}`);
      process.exit(v.ok ? 0 : 4);
    }
    case "send": {
      const platform = key ?? die("send needs slack, telegram or discord");
      const to = need("to");
      const text = need("text");
      const thread = opt("thread");
      const edit = opt("edit");
      const token = (name: string) => process.env[name] ?? die(`${name} is not set`);
      if (platform === "slack") {
        const slack = new Slack(fetchHttp, realClock, { token: token("DDOLMENG_SLACK_TOKEN"), cookie: process.env.DDOLMENG_SLACK_COOKIE }, undefined, new ThreadLedger(`${config.stateDir}/slack-threads.json`));
        if (edit) await slack.edit(to, edit, text);
        else console.log(`SENT ${(await slack.post(to, text, thread)).ts}`);
      } else if (platform === "telegram") {
        const tg = new Telegram(fetchHttp, realClock, token("DDOLMENG_TELEGRAM_TOKEN"));
        const target = { chatId: to, ...(thread ? { threadId: Number(thread) } : {}) };
        if (edit) await tg.edit(target, Number(edit), text);
        else console.log(`SENT ${await tg.send(target, text)}`);
      } else if (platform === "discord") {
        const dc = new Discord(fetchHttp, realClock, await discordToken());
        const channel = discordId(thread ?? to);
        const body = text.replaceAll("\\n", "\n");
        if (edit) await dc.edit(channel, edit, body);
        else {
          const owner = config.discord.ownerId;
          if (flags.values["reply-latest"] && !owner) die("--reply-latest needs discord.ownerId in the config");
          const replyTo = opt("reply-to") || (flags.values["reply-latest"] ? await dc.latestFrom(channel, owner) : undefined);
          console.log(`SENT ${await dc.send(channel, body, replyTo)}`);
        }
      } else die(`unknown platform ${platform}`);
      break;
    }
    case "thread": {
      if (key !== "discord") die("thread supports discord");
      const dc = new Discord(fetchHttp, realClock, await discordToken());
      const owner = config.discord.ownerId;
      console.log(await dc.createThread(discordId(need("channel")), need("name"), owner ? [owner] : []));
      break;
    }
    case "react": {
      if (key !== "discord") die("react supports discord");
      const dc = new Discord(fetchHttp, realClock, await discordToken());
      const [ch, msg] = [discordId(need("channel")), need("msg")];
      if (flags.values.remove) await dc.unreact(ch, msg);
      else await dc.react(ch, msg);
      console.log(flags.values.remove ? "UNREACTED" : "REACTED");
      break;
    }
    case "kakao-filter": {
      const { main } = await import("./kakao/filter.ts");
      await main(rest);
      break;
    }
    case "kakao-send":
      console.log(JSON.stringify(await kakaoSend(run, need("chat"), need("text"))));
      break;
    case "apple-watch":
      await appleWatch(config.stateDir, Boolean(flags.values.once));
      break;
    case "wait-until": {
      const target = Date.parse(key ?? "");
      if (!Number.isFinite(target)) die("usage: ddolmeng wait-until <ISO time, e.g. 2026-10-28T07:00:00+09:00>");
      for (let left = target - Date.now(); left > 0; left = target - Date.now()) await Bun.sleep(Math.min(left, 20_000));
      console.log(`WAITED_UNTIL ${new Date(target).toISOString()}`);
      break;
    }
    case "presence": {
      if (key === "slack") {
        const auth = { token: process.env.DDOLMENG_SLACK_TOKEN ?? die("DDOLMENG_SLACK_TOKEN is not set"), cookie: process.env.DDOLMENG_SLACK_COOKIE ?? die("DDOLMENG_SLACK_COOKIE is not set (user-token presence needs the d cookie)") };
        const p = slackPresence(new Slack(fetchHttp, realClock, auth), (url, headers) => {
          const options: Bun.WebSocketOptions = { headers: { ...headers } };
          const ws = new WebSocket(url, options);
          return { isOpen: () => ws.readyState === WebSocket.OPEN, send: (f) => ws.send(f), close: () => ws.close() };
        }, auth);
        console.log("PRESENCE_READY slack");
        await every(1, async () => console.log(`PRESENCE slack ${await p.hold()}`));
      } else if (key === "discord") {
        const token = await discordToken();
        discordPresence(() => {
          const ws = new WebSocket("wss://gateway.discord.gg/?v=10&encoding=json");
          let handler: (d: string) => void = () => {};
          ws.addEventListener("message", (e) => handler(String(e.data)));
          return { send: (d) => ws.send(d), close: () => ws.close(), onMessage: (cb) => { handler = cb; } };
        }, token, realTimers);
        console.log("PRESENCE_READY discord");
        await new Promise(() => {});
      } else die("presence needs slack or discord");
      break;
    }
    case "inbound": {
      if (key === "discord") {
        const d = config.discord;
        if (!d.ownerId) die("inbound discord needs discord.ownerId in the config");
        const real = `${config.stateDir}/discord-seen.json`;
        const dry = Boolean(flags.values.dry);
        const seenFile = dry ? process.env.DDOLMENG_SEEN_FILE ?? "" : real;
        if (dry && (!seenFile || seenFile === real)) die("--dry needs DDOLMENG_SEEN_FILE pointing at a private copy of the seen state");
        const token = await discordToken();
        const rest = new Discord(fetchHttp, realClock, token);
        const url = process.env.DDOLMENG_GATEWAY_URL ?? GATEWAY_URL;
        await startInbound({ token, ownerId: d.ownerId, guildId: d.guildId, dmChannelId: d.dmChannelId, catchupMs: Number(process.env.DDOLMENG_CATCHUP_MS ?? d.catchupMs), dry }, {
          rest,
          open: (): GatewayConn => {
            const ws = new WebSocket(url);
            return {
              send: (s) => ws.send(s),
              close: (code) => ws.close(code),
              onMessage: (cb) => ws.addEventListener("message", (e) => cb(String(e.data))),
              onClose: (cb) => ws.addEventListener("close", (e) => cb(e.code)),
            };
          },
          timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as Timer), setInterval: (cb, ms) => setInterval(cb, ms), clearInterval: (h) => clearInterval(h as Timer) },
          now: () => Date.now(),
          random: Math.random,
          log: (line) => console.log(line),
          seen: { read: () => Bun.file(seenFile).json(), write: async (v) => { await Bun.write(seenFile, JSON.stringify(v)); } },
          transcribe: async (fileUrl, filename, id) => {
            const path = join(tmpdir(), `ddolmeng-voice-${id}-${filename.replace(/[^\w.-]/g, "_")}`);
            await Bun.write(path, await fetch(fileUrl).then((r) => r.arrayBuffer()));
            return transcribe(run, config.hooks.transcribe, path);
          },
        });
        await new Promise(() => {});
      }
      if (key !== "slack") die("inbound supports slack or discord");
      const auth = { token: process.env.DDOLMENG_SLACK_TOKEN ?? die("DDOLMENG_SLACK_TOKEN is not set"), cookie: process.env.DDOLMENG_SLACK_COOKIE };
      const ledger = new ThreadLedger(`${config.stateDir}/slack-threads.json`);
      const slack = new Slack(fetchHttp, realClock, auth, undefined, ledger);
      const me = String((await slack.call("auth.test", {})).user_id ?? die("auth.test returned no user_id"));
      console.log("INBOUND_READY slack");
      // Kept across polls, so an unread channel is reported when it appears or its count changes.
      const inboundState = newInboundState();
      await every(loopMin, async () => {
        for (const i of await pollSlackInbound(slack, ledger, { selfUserId: me }, inboundState)) console.log(`INBOUND ${i.source} ${i.channel} ${i.threadTs ?? "-"} ${i.ts || "-"} ${i.user ?? "-"} ${JSON.stringify((i.text ?? "").slice(0, 200))}`);
      });
      break;
    }
    case "transcribe":
      console.log(await transcribe(run, config.hooks.transcribe, key ?? die("transcribe needs an audio file path")));
      break;
    default:
      console.log(USAGE);
      process.exit(command ? 1 : 0);
  }
} catch (e) {
  if (e instanceof LaunchError || e instanceof UnsafeMessageError || e instanceof MessengerError || e instanceof TranscriptionError) die(e.message);
  throw e;
}
