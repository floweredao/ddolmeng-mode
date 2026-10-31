// Discord inbound for the lead: one gateway socket that keeps the bot online and prints each new owner
// message as one INBOUND line. Run it as a persistent monitor with filter ^(INBOUND|PRESENCE_) and
// wakes_per_hour 360 (references/setup.md). Every line ends with at=<ISO time it was printed>.
//
// - Zombie sockets: a heartbeat whose ACK has not arrived by the next beat means the socket is dead
//   even though it never closed, so it reconnects (PRESENCE_RECONNECT reason=zombie ...).
// - Missed messages: on every READY and every catchupMs, the DM, the guild's text channels and its
//   active threads are read back in pages of 50, newest first, until a page reaches what the last run
//   saw. Newest-N rather than after=seen, because a live message can advance seen past an older one
//   that never arrived. Handled ids are deduplicated, and a channel with more unseen history than the
//   page budget is reported as truncated instead of being skipped quietly.
// - Routine sweeps print GATEWAY_CATCHUP, which the monitor filter ignores, so they never wake the lead.
import type { Discord, DiscordMessage } from "./discord.ts";
import { EYES } from "./discord.ts";

export const GATEWAY_URL = "wss://gateway.discord.gg/?v=10&encoding=json";
// GUILDS | GUILD_MESSAGES | DIRECT_MESSAGES | MESSAGE_CONTENT
export const INBOUND_INTENTS = (1 << 0) | (1 << 9) | (1 << 12) | (1 << 15);
// One catch-up reads at most CATCHUP_MAX_PAGES pages of CATCHUP_PAGE messages per channel, so a very
// busy channel cannot page forever. Hitting the bound is reported, never silently dropped.
export const CATCHUP_PAGE = 50;
export const CATCHUP_MAX_PAGES = 5;

export type GatewayConn = {
  send(data: string): void;
  close(code?: number): void;
  onMessage(cb: (data: string) => void): void;
  onClose(cb: (code: number) => void): void;
};

export type Timers = {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
  setInterval(cb: () => void, ms: number): unknown;
  clearInterval(h: unknown): void;
};

export type InboundOptions = {
  readonly token: string;
  readonly ownerId: string;
  readonly guildId?: string;
  readonly dmChannelId?: string;
  readonly catchupMs: number;
  readonly dry: boolean;
};

export type InboundDeps = {
  readonly rest: Discord;
  readonly open: () => GatewayConn;
  readonly timers: Timers;
  readonly now: () => number;
  readonly random: () => number;
  readonly log: (line: string) => void;
  readonly seen: { read(): Promise<Record<string, string>>; write(v: Record<string, string>): Promise<void> };
  readonly transcribe?: (url: string, filename: string, messageId: string) => Promise<string>;
};

const DISCORD_EPOCH = 1420070400000n;
export const snowflakeTime = (id: string): string => new Date(Number((BigInt(id) >> 22n) + DISCORD_EPOCH)).toISOString();
export const snowflakeAt = (ms: number): string => String((BigInt(ms) - DISCORD_EPOCH) << 22n);

type Frame = { op: number; s?: number | null; t?: string; d?: Record<string, unknown> & { heartbeat_interval?: number } };
type Channel = { id: string; type: number; name?: string };

export const startInbound = async (o: InboundOptions, deps: InboundDeps): Promise<{ catchUp(why: string): Promise<void>; stop(): void }> => {
  const out = (line: string) => deps.log(`${line} at=${new Date(deps.now()).toISOString()}`);
  const seen = await deps.seen.read().catch(() => ({}) as Record<string, string>);
  // Only messages after what the last run saw (or after this start) are owed; older ones were handled then.
  const base: Record<string, string> = { ...seen };
  const startFloor = snowflakeAt(deps.now());
  const handled = new Set<string>();
  const names: Record<string, string> = o.dmChannelId ? { [o.dmChannelId]: "dm" } : {};
  const owed = (ch: string, id: string) => !handled.has(id) && BigInt(id) > BigInt(base[ch] ?? startFloor);

  const handle = async (m: DiscordMessage & { channel_id: string }, via: string) => {
    if (m.author?.id !== o.ownerId) return;
    const ch = m.channel_id;
    if (!owed(ch, m.id)) return;
    handled.add(m.id);
    if (!seen[ch] || BigInt(m.id) > BigInt(seen[ch])) seen[ch] = m.id;
    await deps.seen.write(seen);
    if (!o.dry) await deps.rest.react(ch, m.id, EYES).catch((e: unknown) => out(`INBOUND_ERROR eyes ${String(e).slice(0, 160)} msg=${m.id}`));
    let text = m.content ?? "";
    for (const a of m.attachments ?? []) {
      const audio = String(a.content_type ?? "").startsWith("audio/") || /\.(ogg|m4a|mp3|wav)$/i.test(a.filename ?? "");
      if (!audio || !deps.transcribe) continue;
      const said = (await deps.transcribe(a.url, a.filename ?? "voice.ogg", m.id).catch(() => "")).trim();
      text = `${text} [voice] ${said || "(transcribe failed)"}`.trim();
    }
    const ref = m.referenced_message;
    const reply = ref ? ` reply_to=${ref.id} ${JSON.stringify(String(ref.content ?? "").slice(0, 120))}` : "";
    out(`INBOUND channel=${names[ch] ?? ch}(${ch}) msg=${m.id} ${JSON.stringify(text)}${reply} via=${via} sent=${snowflakeTime(m.id)}`);
  };

  const catchUpOnce = async (why: string) => {
    const ids = o.dmChannelId ? [o.dmChannelId] : [];
    if (o.guildId) {
      const chans = await deps.rest.call<Channel[]>("GET", `/guilds/${o.guildId}/channels`);
      const active = await deps.rest.call<{ threads?: Channel[] }>("GET", `/guilds/${o.guildId}/threads/active`);
      for (const c of [...chans, ...(active.threads ?? [])]) {
        if (![0, 11, 12].includes(c.type)) continue;
        ids.push(c.id);
        if (c.name) names[c.id] = c.name;
      }
    }
    let found = 0;
    let failed = 0;
    let truncated = 0;
    for (const id of ids) {
      const floor = BigInt(base[id] ?? startFloor);
      const missed: DiscordMessage[] = [];
      let before: string | undefined;
      let reachedSeen = false;
      let unreadable = false;
      for (let page = 0; page < CATCHUP_MAX_PAGES; page++) {
        const msgs = await deps.rest.recent(id, CATCHUP_PAGE, before).catch(() => undefined);
        if (!msgs) { unreadable = true; break; }
        missed.push(...msgs.filter((x) => x.author?.id === o.ownerId && owed(id, x.id)));
        const oldest = msgs.at(-1)?.id;
        if (!oldest || msgs.length < CATCHUP_PAGE || BigInt(oldest) <= floor) { reachedSeen = true; break; }
        before = oldest;
      }
      if (unreadable) { failed++; continue; }
      if (!reachedSeen) truncated++;
      // Oldest first across every page, so the lead reads the missed conversation in the order it happened.
      for (const m of missed.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))) {
        found++;
        await handle({ ...m, channel_id: id }, `catchup-${why}`);
      }
    }
    if (o.dry || found || failed || truncated) out(`GATEWAY_CATCHUP why=${why} channels=${ids.length} recovered=${found} failed=${failed} truncated=${truncated}`);
  };
  let running: Promise<void> | undefined;
  const catchUp = (why: string): Promise<void> => {
    running ??= catchUpOnce(why)
      .catch((e: unknown) => out(`INBOUND_ERROR catchup ${String(e).slice(0, 200)}`))
      .finally(() => { running = undefined; });
    return running;
  };

  let generation = 0;
  let stopped = false;
  const connect = () => {
    const gen = ++generation;
    const ws = deps.open();
    let seq: number | null = null;
    let beat: unknown;
    let first: unknown;
    let acked = true;
    let done = false;
    const send = (f: unknown) => {
      try { ws.send(JSON.stringify(f)); } catch (e) { out(`GATEWAY_SEND_FAILED ${String(e).slice(0, 120)}`); }
    };
    const reconnect = (reason: string, delay = 3000) => {
      if (done || gen !== generation) return;
      done = true;
      if (beat !== undefined) deps.timers.clearInterval(beat);
      if (first !== undefined) deps.timers.clearTimeout(first);
      if (stopped) return;
      out(`PRESENCE_RECONNECT ${reason}`);
      try { ws.close(4000); } catch { /* close on a dead socket throws; nothing to do */ }
      deps.timers.setTimeout(connect, delay);
    };
    const heartbeat = () => {
      if (!acked) return reconnect("reason=zombie no heartbeat ACK", 1000);
      acked = false;
      send({ op: 1, d: seq });
    };
    ws.onMessage((raw) => {
      if (done) return;
      const m = JSON.parse(raw) as Frame;
      if (typeof m.s === "number") seq = m.s;
      if (m.op === 10 && m.d?.heartbeat_interval) {
        const every = m.d.heartbeat_interval;
        first = deps.timers.setTimeout(heartbeat, deps.random() * every);
        beat = deps.timers.setInterval(heartbeat, every);
        send({ op: 2, d: { token: o.token, intents: INBOUND_INTENTS, properties: { os: process.platform, browser: "ddolmeng", device: "ddolmeng" }, presence: { status: "online", since: null, activities: [], afk: false } } });
      }
      if (m.op === 11) acked = true;
      if (m.op === 1) send({ op: 1, d: seq });
      if (m.op === 7 || m.op === 9) return reconnect(`reason=op${m.op}`);
      if (m.op !== 0) return;
      if (m.t === "READY") {
        out(`PRESENCE_READY discord${o.dry ? " dry" : ""}`);
        void catchUp("ready");
      }
      if (m.t === "THREAD_CREATE" && typeof m.d?.id === "string" && typeof m.d.name === "string") names[m.d.id] = m.d.name;
      if (m.t === "MESSAGE_CREATE" && m.d) handle(m.d as unknown as DiscordMessage & { channel_id: string }, "gateway").catch((e: unknown) => out(`INBOUND_ERROR ${String(e).slice(0, 200)}`));
    });
    ws.onClose((code) => {
      if (code === 4014) out("INBOUND_ERROR message content intent not enabled in the Developer Portal");
      reconnect(`code=${code}`);
    });
  };
  connect();
  const sweep = deps.timers.setInterval(() => void catchUp("periodic"), o.catchupMs);
  return {
    catchUp,
    stop() {
      stopped = true;
      deps.timers.clearInterval(sweep);
      generation++;
    },
  };
};
