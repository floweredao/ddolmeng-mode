import { fill } from "./config.ts";
import { type FlowDeps, tellLane } from "./done-flow.ts";
import { ackSeen, readScreen } from "./panes.ts";
import { type Lane, statusOf } from "./registry.ts";

export const lastReportLine = (screen: string, key: string): string | null => {
  const grammar = new RegExp(`\\[REPORT\\] ${key.replace(/[.]/g, "\\.")} \\| (milestone|blocker|question|done) \\| (?!<what)\\S`);
  const hits = screen.split("\n").flatMap((l) => (grammar.test(l) ? [l.slice(l.indexOf("[REPORT]"))] : []));
  return hits.at(-1)?.replace(/["'\])\s,]+$/, "") ?? null;
};

export const scrubForThread = (line: string, home: string): string =>
  line
    .replace(/^\[REPORT\]\s*[^|]*\|\s*[^|]*\|\s*/, "")
    .split(home).join("~")
    .replace(/\/(Users|home|Volumes|private)\/\S+/g, "(local path)")
    .replace(/\bw\w+:p\w+\b/g, "(pane)")
    .replace(/`/g, "'")
    .trim();

export type SweepAct = { readonly kind: "nudged" | "posted" | "no-report" | "unacked" | "not-sent"; readonly lane: string; readonly detail: string };

const ACK_AFTER_MS = 3 * 60_000;

const lastHeard = (lane: Lane): number => lane.lastReplyAt ?? Date.parse(lane.openedAt);

export const freshnessTick = async (deps: FlowDeps, home: string): Promise<SweepAct[]> => {
  const acts: SweepAct[] = [];
  const now = deps.clock.now();
  for (const lane of await deps.registry.open()) {
    if (statusOf(lane) !== "working" || !lane.pane) continue;
    const heard = lastHeard(lane);
    const silentMin = Math.round((now - heard) / 60_000);
    let current = lane;
    const msg = current.lastMsg;
    if (msg && !msg.acked && !msg.flagged && now - msg.at >= ACK_AFTER_MS) {
      const problem: SweepAct | null = !msg.ok
        ? { kind: "not-sent", lane: lane.key, detail: `${msg.id} ${msg.reason ?? ""}`.trim() }
        : ackSeen(await readScreen(deps.run, lane.pane, 200), msg.id) ? null : { kind: "unacked", lane: lane.key, detail: `${msg.id} no ACK after ${Math.round((now - msg.at) / 60_000)} min` };
      if (problem) acts.push(problem);
      current = { ...current, lastMsg: { ...msg, ...(problem ? { flagged: true } : { acked: true }) } };
      await deps.registry.write(current);
    }
    if (silentMin >= deps.config.nudgeAfterMin && (current.lastNudgeAt ?? 0) < heard) {
      await tellLane(deps, current, `[LEAD] your work thread has had no update for ${silentMin} min. Post a 1-2 sentence progress line (done since last, next) and keep its status true.`);
      current = { ...((await deps.registry.read(lane.key)) ?? current), lastNudgeAt: now };
      await deps.registry.write(current);
      acts.push({ kind: "nudged", lane: lane.key, detail: `${silentMin} min silent` });
    }
    const hook = deps.config.hooks.threadReply;
    if (silentMin >= deps.config.postAfterMin && hook && lane.thread !== "none" && (current.lastAutoReplyAt ?? 0) < heard) {
      const report = lastReportLine(await readScreen(deps.run, lane.pane, 200), lane.key);
      if (!report) {
        acts.push({ kind: "no-report", lane: lane.key, detail: "pane has no [REPORT] line" });
        continue;
      }
      const text = `Progress (from the lane's last report): ${scrubForThread(report, home)}`;
      await deps.run(fill(hook, { thread: lane.thread, text, key: lane.key }));
      await deps.registry.write({ ...current, lastAutoReplyAt: now });
      acts.push({ kind: "posted", lane: lane.key, detail: text });
    }
  }
  return acts;
};
