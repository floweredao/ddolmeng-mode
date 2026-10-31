import { afterEach, beforeEach, expect, test } from "bun:test";

import { claimDone, closeLane, objectDone, watchTick } from "../src/done-flow.ts";
import { ackSeen, sendVerified, UnsafeTextError } from "../src/panes.ts";
import { type Lane, Registry, statusOf } from "../src/registry.ts";
import { defaultConfig } from "../src/config.ts";
import { run } from "../src/run.ts";
import { realpathSync, rmSync, symlinkSync } from "node:fs";
import { agentPane, depsFor, fakeClock, newWorld, sent, withState, type World, WT } from "./fakes.ts";

const T0 = Date.parse("2026-01-01T12:00:00.000Z");
const MIN = 60_000;
const lane: Lane = { key: "demo-lane", title: "demo", thread: "chat:team/123", pane: "w:p1", brief: "/briefs/demo.md", done: "merged acme/app#1; closed acme/app#2", cwd: "/repo", openedAt: new Date(T0 - 60 * MIN).toISOString() };

let state: ReturnType<typeof withState>;
let world: World;
const at = (ms: number) => depsFor(world, fakeClock(ms), state.dir, { hooks: { threadDone: ["notify", "{thread}", "{text}"] } });
const closedVia = () => world.calls.filter((c) => c[0] === "herdr" && (c[1] === "pane" || c[1] === "tab") && c[2] === "close");

beforeEach(async () => {
  state = withState();
  world = newWorld();
  world.panes = [agentPane("w:p1")];
  await at(T0).registry.write(lane);
});
afterEach(() => state.done());

test("an objection inside the window keeps the lane open and the lane hears why", async () => {
  await claimDone(at(T0), lane, "merged acme/app#1 abc123");
  await objectDone(at(T0 + MIN), (await at(T0).registry.read("demo-lane")) ?? lane, ["changelog entry missing"]);
  await watchTick(at(T0 + 6 * MIN));
  const after = await at(T0).registry.read("demo-lane");
  expect(after && statusOf(after)).toBe("not-done");
  expect(closedVia()).toHaveLength(0);
  expect(sent(world).some((t) => t.startsWith("[LEAD] not done: changelog entry missing"))).toBe(true);
});

test("five quiet minutes after a claim the lane is closed, its thread marked done and its worktree removed", async () => {
  await claimDone(at(T0), lane, "merged acme/app#1 abc123");
  expect(await watchTick(at(T0 + 4 * MIN))).toEqual(["LANE_DONE_CLAIMED demo-lane w:p1 merged acme/app#1 abc123"]);
  expect(closedVia()).toHaveLength(0);
  const lines = await watchTick(at(T0 + 5 * MIN + 1));
  expect(lines[0]).toStartWith("LANE_CLOSED demo-lane");
  expect(closedVia()).toEqual([["herdr", "pane", "close", "w:p1"]]);
  expect(world.calls).toContainEqual(["notify", "chat:team/123", "Done: merged acme/app#1 abc123"]);
  expect(world.calls).toContainEqual(["git", "-C", WT, "worktree", "remove", WT]);
  const after = await at(T0).registry.read("demo-lane");
  expect(after && statusOf(after)).toBe("closed");
  expect(await watchTick(at(T0 + 9 * MIN))).toEqual([]);
});

test("commits that reached no remote block the close and name the worktree", async () => {
  world.aheadCount = "2";
  await claimDone(at(T0), lane, "merged acme/app#1");
  await watchTick(at(T0 + 6 * MIN));
  const after = await at(T0).registry.read("demo-lane");
  expect(after?.objection?.reasons).toEqual([`unpushed work in ${WT}`]);
  expect(closedVia()).toHaveLength(0);
});

test("uncommitted tracked changes also block the close", async () => {
  world.dirty = " M src/app.ts";
  await claimDone(at(T0), lane, "merged acme/app#1");
  await watchTick(at(T0 + 6 * MIN));
  expect((await at(T0).registry.read("demo-lane"))?.objection?.reasons).toEqual([`unpushed work in ${WT}`]);
  expect(closedVia()).toHaveLength(0);
});

test("a Done signal that does not read back live becomes the objection", async () => {
  world.issueState = "OPEN";
  await claimDone(at(T0), lane, "merged acme/app#1");
  await watchTick(at(T0 + 6 * MIN));
  const after = await at(T0).registry.read("demo-lane");
  expect(after && statusOf(after)).toBe("not-done");
  expect(after?.objection?.reasons).toEqual(["closed acme/app#2 -> OPEN"]);
  expect(closedVia()).toHaveLength(0);
});

test("a watcher restarted inside the window keeps the original deadline and announces the claim once", async () => {
  await claimDone(at(T0), lane, "merged acme/app#1");
  const first = await watchTick(at(T0 + 2 * MIN));
  const afterRestart = await watchTick(at(T0 + 3 * MIN));
  const settled = await watchTick(at(T0 + 6 * MIN));
  expect(first).toHaveLength(1);
  expect(afterRestart).toEqual([]);
  expect(settled[0]).toStartWith("LANE_CLOSED demo-lane");
  expect(closedVia()).toHaveLength(1);
});

test("closing directly refuses while a signal is not live and leaves the pane alone", async () => {
  world.prState = "OPEN";
  const r = await closeLane(at(T0), lane, "manual");
  expect(r.closed).toBe(false);
  expect(r.lines.at(-1)).toStartWith("REFUSED demo-lane");
  expect(closedVia()).toHaveLength(0);
});

test("text still sitting in the pane input gets one more Enter, never a stream of them", async () => {
  world.stuckReads = 1;
  const once = await sendVerified(at(T0).run, at(T0).clock, "w:p1", "[LEAD] stuck text still here");
  expect(once.ok).toBe(true);
  expect(world.calls.filter((c) => c[2] === "send-keys")).toHaveLength(2);
  world.calls = [];
  world.stuckReads = 99;
  const stuck = await sendVerified(at(T0).run, at(T0).clock, "w:p1", "[LEAD] stuck text still here");
  expect(stuck).toMatchObject({ ok: false, reason: "text still on the input line" });
  expect(world.calls.filter((c) => c[2] === "send-keys")).toHaveLength(2);
});

test("a shell, a stopped agent, an open approval prompt or a half-typed input line gets nothing", async () => {
  const cases: [World["panes"], string, RegExp][] = [
    [[{ pane_id: "w:p1", workspace_id: "w" }], "❯ ", /runs no agent/],
    [[agentPane("w:p1", "unknown")], "❯ ", /agent is unknown/],
    [[agentPane("w:p1", "blocked")], "Allow this command? (y/n)", /approval or question open/],
    [[agentPane("w:p1", "idle")], "❯ half a sentence the owner is typing", /input line is not empty/],
    [[], "❯ ", /not found/],
  ];
  for (const [panes, screen, why] of cases) {
    world.calls = [];
    world.panes = panes;
    world.screen = screen;
    const r = await sendVerified(at(T0).run, at(T0).clock, "w:p1", "[LEAD] hello");
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(why);
    expect(sent(world)).toEqual([]);
  }
});

test("each message carries its own id, and only the lane's ACK line counts as received", async () => {
  const a = await sendVerified(at(T0).run, at(T0).clock, "w:p1", "[LEAD] one");
  const b = await sendVerified(at(T0).run, at(T0).clock, "w:p1", "[LEAD] two");
  expect(a.id).not.toBe(b.id);
  expect(sent(world)).toEqual([`[LEAD] one [msg:${a.id}]`, `[LEAD] two [msg:${b.id}]`]);
  expect(ackSeen(`> [LEAD] one [msg:${a.id}]`, a.id)).toBe(false);
  expect(ackSeen(`ACK ${a.id}\nworking on it`, a.id)).toBe(true);
  expect(ackSeen(`ACK ${a.id}`, b.id)).toBe(false);
});

test("text with a backtick never reaches a pane", async () => {
  await expect(sendVerified(at(T0).run, at(T0).clock, "w:p1", "run `rm -rf`")).rejects.toBeInstanceOf(UnsafeTextError);
  expect(world.calls).toHaveLength(0);
});

// Real git: repository b has a bare origin with main pushed, so a worktree on main has nothing unpushed.
const gitRepos = async (root: string) => {
  const g = (...args: string[]) => run(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...args]);
  await g("init", "-q", `${root}/a`);
  await g("init", "-q", "--bare", `${root}/origin.git`);
  await g("init", "-q", `${root}/b`);
  await g("-C", `${root}/b`, "commit", "-q", "--allow-empty", "-m", "init");
  await g("-C", `${root}/b`, "remote", "add", "origin", `${root}/origin.git`);
  await g("-C", `${root}/b`, "push", "-q", "origin", "HEAD:refs/heads/main");
  await g("-C", `${root}/b`, "fetch", "-q", "origin");
  return g;
};
const realDeps = (root: string) => ({ run, clock: fakeClock(T0), registry: new Registry(`${root}/state`), config: { ...defaultConfig(root), stateDir: `${root}/state`, defaultCwd: `${root}/a` } });
const realLane = (root: string, worktrees: string[]): Lane => ({ key: "x-lane", title: "x", thread: "none", brief: "/b.md", done: 'command ["true"]', cwd: `${root}/a`, worktrees, openedAt: new Date(T0).toISOString() });

test("closing a lane removes a pushed worktree of another repository than its cwd", async () => {
  const root = realpathSync(state.dir);
  const g = await gitRepos(root);
  await g("-C", `${root}/b`, "worktree", "add", "-q", "-b", "x-lane", `${root}/b-x-lane`, "origin/main");
  const r = await closeLane(realDeps(root), realLane(root, [`${root}/b-x-lane`]), "done");
  expect(r.closed).toBe(true);
  expect(await Bun.file(`${root}/b-x-lane/.git`).exists()).toBe(false);
  expect(r.lines.at(-1)).toContain(`worktree ${root}/b-x-lane removed`);
});

test("closing directly refuses while a worktree has commits on no remote or uncommitted changes, and removes nothing", async () => {
  const root = realpathSync(state.dir);
  const g = await gitRepos(root);
  await g("-C", `${root}/b`, "worktree", "add", "-q", "-b", "x-lane", `${root}/b-x-lane`, "origin/main");
  await g("-C", `${root}/b-x-lane`, "commit", "-q", "--allow-empty", "-m", "not pushed");
  await g("-C", `${root}/b`, "worktree", "add", "-q", "--detach", `${root}/b-x-lane-detached`, "origin/main");
  await g("-C", `${root}/b-x-lane-detached`, "commit", "-q", "--allow-empty", "-m", "not pushed, detached");
  await g("-C", `${root}/b`, "worktree", "add", "-q", "-b", "x-lane-dirty", `${root}/b-x-lane-dirty`, "origin/main");
  await Bun.write(`${root}/b-x-lane-dirty/wip.txt`, "wip");
  await g("-C", `${root}/b-x-lane-dirty`, "add", "wip.txt");
  const deps = realDeps(root);
  const wts = [`${root}/b-x-lane`, `${root}/b-x-lane-detached`, `${root}/b-x-lane-dirty`];
  const r = await closeLane(deps, realLane(root, wts), "done");
  expect(r.closed).toBe(false);
  for (const wt of wts) {
    expect(await Bun.file(`${wt}/.git`).exists()).toBe(true);
    expect(r.lines).toContain(`REFUSED x-lane: unpushed work in ${wt}`);
  }
  expect(await deps.registry.read("x-lane")).toBeNull();
});

test("a worktree recorded through a symlinked path is checked and removed once, not twice", async () => {
  const root = realpathSync(state.dir);
  const g = await gitRepos(root);
  await g("-C", `${root}/b`, "worktree", "add", "-q", "-b", "x-lane", `${root}/b-x-lane`, "origin/main");
  symlinkSync(root, `${root}-link`);
  try {
    const r = await closeLane(realDeps(root), { ...realLane(root, [`${root}-link/b-x-lane`]), cwd: `${root}/b` }, "done");
    expect(r.closed).toBe(true);
    const receipt = r.lines.at(-1) ?? "";
    expect(receipt.match(/worktree \S+ (removed|kept)/g)).toHaveLength(1);
    expect(receipt).toContain("removed");
  } finally {
    rmSync(`${root}-link`);
  }
});
