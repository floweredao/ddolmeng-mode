import { expect, test } from "bun:test";

import { Discord } from "../src/messenger/discord.ts";
import { type GatewayConn, snowflakeAt, startInbound } from "../src/messenger/discord-gateway.ts";
import type { HttpRequest, HttpResponse } from "../src/messenger/http.ts";
import { fakeClock } from "./fakes.ts";

const OWNER = "100";
const DM = "200";
const NOW = Date.parse("2026-10-28T09:00:00Z");
const idAt = (ms: number) => snowflakeAt(ms);
const ok = (body: unknown): HttpResponse => ({ status: 200, headers: {}, body: JSON.stringify(body) });

const harness = (history: Record<string, unknown[]> = {}, seenStart: Record<string, string> = {}) => {
  const requests: HttpRequest[] = [];
  const rest = new Discord(async (req) => {
    requests.push(req);
    const path = req.url.replace("https://discord.com/api/v10", "");
    const list = /^\/channels\/(\w+)\/messages\?(.*)$/.exec(path);
    if (list) {
      // Discord answers newest first, and `before` asks for the page older than that message.
      const query = new URLSearchParams(list[2] ?? "");
      const all = (history[list[1] ?? ""] ?? []) as { id: string }[];
      const before = query.get("before");
      const from = before ? all.findIndex((m) => m.id === before) + 1 : 0;
      return ok(all.slice(from, from + Number(query.get("limit") ?? 50)));
    }
    return ok({});
  }, fakeClock(NOW), "BOT");
  const conns: { sent: unknown[]; msg: (f: unknown) => void; close: (code: number) => void; closed: boolean }[] = [];
  const open = (): GatewayConn => {
    const c = { sent: [] as unknown[], msg: (_: unknown) => {}, close: (_: number) => {}, closed: false };
    conns.push(c);
    return {
      send: (d) => c.sent.push(JSON.parse(d)),
      close: () => { c.closed = true; },
      onMessage: (cb) => { c.msg = (f) => cb(JSON.stringify(f)); },
      onClose: (cb) => { c.close = cb; },
    };
  };
  const timeouts: (() => void)[] = [];
  const intervals = new Map<number, () => void>();
  let n = 0;
  const lines: string[] = [];
  let seen = { ...seenStart };
  const deps = {
    rest,
    open,
    timers: {
      setTimeout: (cb: () => void) => { timeouts.push(cb); return timeouts.length; },
      clearTimeout: () => {},
      setInterval: (cb: () => void) => { intervals.set(++n, cb); return n; },
      clearInterval: (h: unknown) => { intervals.delete(h as number); },
    },
    now: () => NOW,
    random: () => 0,
    log: (l: string) => lines.push(l),
    seen: { read: async () => seen, write: async (v: Record<string, string>) => { seen = { ...v }; } },
  };
  const reactions = () => requests.filter((r) => r.method === "PUT" && r.url.includes("/reactions/")).map((r) => r.url.replace("https://discord.com/api/v10", ""));
  return { deps, conns, lines, timeouts, intervals, reactions, seenNow: () => seen };
};
const opts = (dry = false) => ({ token: "BOT", ownerId: OWNER, dmChannelId: DM, catchupMs: 120_000, dry });
const hello = { op: 10, d: { heartbeat_interval: 41_250 } };
const settle = () => new Promise((r) => setImmediate(r));

test("an owner message from the gateway prints one INBOUND line with reply_to, via, sent and at, and gets the eyes reaction", async () => {
  const h = harness();
  await startInbound(opts(), h.deps);
  const c = h.conns[0];
  c?.msg(hello);
  expect((c?.sent[0] as { op: number; d: { intents: number } }).d.intents).toBe((1 << 0) | (1 << 9) | (1 << 12) | (1 << 15));
  const id = idAt(NOW + 1000);
  c?.msg({ op: 0, s: 2, t: "MESSAGE_CREATE", d: { id, channel_id: DM, content: "fix it", author: { id: OWNER }, referenced_message: { id: "9", content: "earlier" } } });
  c?.msg({ op: 0, s: 3, t: "MESSAGE_CREATE", d: { id: idAt(NOW + 2000), channel_id: DM, content: "not mine", author: { id: "999" } } });
  await settle();
  const inbound = h.lines.filter((l) => l.startsWith("INBOUND "));
  expect(inbound).toEqual([`INBOUND channel=dm(${DM}) msg=${id} "fix it" reply_to=9 "earlier" via=gateway sent=2026-10-28T09:00:01.000Z at=2026-10-28T09:00:00.000Z`]);
  expect(h.reactions()).toEqual([`/channels/${DM}/messages/${id}/reactions/%F0%9F%91%80/@me`]);
  expect(h.seenNow()[DM]).toBe(id);
});

test("a heartbeat with no ACK before the next beat is a zombie socket: it reconnects and identifies again", async () => {
  const h = harness();
  await startInbound(opts(), h.deps);
  h.conns[0]?.msg(hello);
  const beat = [...h.intervals.values()].at(-1);
  beat?.();
  expect(h.conns[0]?.sent.at(-1)).toEqual({ op: 1, d: null });
  beat?.();
  expect(h.lines.some((l) => l.startsWith("PRESENCE_RECONNECT reason=zombie"))).toBe(true);
  expect(h.conns[0]?.closed).toBe(true);
  h.timeouts.at(-1)?.();
  expect(h.conns).toHaveLength(2);
  h.conns[1]?.msg(hello);
  expect((h.conns[1]?.sent[0] as { op: number }).op).toBe(2);
});

test("an ACKed heartbeat keeps the socket, and op 1 from the server is answered at once", async () => {
  const h = harness();
  await startInbound(opts(), h.deps);
  const c = h.conns[0];
  c?.msg(hello);
  const beat = [...h.intervals.values()].at(-1);
  beat?.();
  c?.msg({ op: 11 });
  beat?.();
  c?.msg({ op: 1 });
  expect(h.lines.some((l) => l.startsWith("PRESENCE_RECONNECT"))).toBe(false);
  expect(c?.sent.filter((f) => (f as { op: number }).op === 1)).toHaveLength(3);
});

const noise = (count: number, firstAt: number) =>
  Array.from({ length: count }, (_, i) => ({ id: idAt(firstAt + i * 10), content: "noise", author: { id: "999" } })).reverse();

test("catch-up pages past the newest 50, so an owner message behind a busy channel is still recovered", async () => {
  const older = idAt(NOW + 1000);
  const h = harness({ [DM]: [...noise(60, NOW + 2000), { id: older, content: "please look", author: { id: OWNER } }] });
  const inbound = await startInbound(opts(), h.deps);
  await inbound.catchUp("ready");
  expect(h.lines.filter((l) => l.startsWith("INBOUND ")).map((l) => l.split(" ")[2])).toEqual([`msg=${older}`]);
});

test("a channel with more history than the page budget reports truncated instead of skipping it silently", async () => {
  const h = harness({ [DM]: noise(300, NOW + 1000) });
  const inbound = await startInbound(opts(), h.deps);
  await inbound.catchUp("periodic");
  expect(h.lines.find((l) => l.startsWith("GATEWAY_CATCHUP"))).toContain("truncated=1");
});

test("catch-up on READY recovers an owner message older than one a live event already marked seen", async () => {
  const missed = idAt(NOW + 1000);
  const live = idAt(NOW + 2000);
  const h = harness({ [DM]: [{ id: live, content: "second", author: { id: OWNER } }, { id: missed, content: "first", author: { id: OWNER } }] });
  const inbound = await startInbound(opts(), h.deps);
  const c = h.conns[0];
  c?.msg(hello);
  c?.msg({ op: 0, s: 1, t: "MESSAGE_CREATE", d: { id: live, channel_id: DM, content: "second", author: { id: OWNER } } });
  await settle();
  await inbound.catchUp("ready");
  const inboundLines = h.lines.filter((l) => l.startsWith("INBOUND "));
  expect(inboundLines).toHaveLength(2);
  expect(inboundLines[1]).toContain(`msg=${missed} "first" via=catchup-ready`);
});

test("messages at or before the saved seen id are not replayed after a restart, and dry mode adds no reaction", async () => {
  const old = idAt(NOW - 60_000);
  const fresh = idAt(NOW - 30_000);
  const h = harness({ [DM]: [{ id: fresh, content: "new", author: { id: OWNER } }, { id: old, content: "old", author: { id: OWNER } }] }, { [DM]: old });
  const inbound = await startInbound(opts(true), h.deps);
  await inbound.catchUp("ready");
  expect(h.lines.filter((l) => l.startsWith("INBOUND ")).map((l) => /msg=(\d+)/.exec(l)?.[1])).toEqual([fresh]);
  expect(h.reactions()).toEqual([]);
  expect(h.lines.some((l) => l.startsWith("GATEWAY_CATCHUP why=ready channels=1 recovered=1 failed=0"))).toBe(true);
});

test("close code 4014 reports the missing message content intent and reconnects", async () => {
  const h = harness();
  await startInbound(opts(), h.deps);
  h.conns[0]?.close(4014);
  expect(h.lines.some((l) => l.startsWith("INBOUND_ERROR message content intent"))).toBe(true);
  expect(h.lines.some((l) => l.startsWith("PRESENCE_RECONNECT code=4014"))).toBe(true);
});
