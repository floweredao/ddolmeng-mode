import type { Clock, Runner } from "./run.ts";

export type Pane = {
  readonly pane_id: string;
  readonly workspace_id: string;
  readonly tab_id?: string;
  readonly agent?: string;
  readonly agent_status?: string;
  readonly title?: string;
  readonly cwd?: string;
};

export class UnsafeTextError extends Error {}

export const listPanes = async (run: Runner): Promise<Pane[]> => {
  const r = await run(["herdr", "pane", "list"]);
  if (r.code !== 0) throw new Error(`herdr pane list failed: ${r.err || r.out}`);
  return (JSON.parse(r.out) as { result: { panes: Pane[] } }).result.panes;
};

export const readScreen = async (run: Runner, pane: string, lines?: number): Promise<string> =>
  (await run(["herdr", "pane", "read", pane, "--source", lines ? "recent" : "visible", ...(lines ? ["--lines", String(lines)] : [])])).out;

const inputLine = (screen: string): string | null => {
  const prompts = screen.split("\n").filter((l) => l.trimStart().startsWith("❯"));
  const last = prompts.at(-1);
  return last === undefined ? null : last.trimStart().slice(1).trim();
};

// herdr agent states: idle, working, blocked (approval or question UI), done, unknown (shell, stopped or starting).
const READY = new Set(["idle", "working", "done"]);

export const unsafeTarget = async (run: Runner, pane: string): Promise<string | null> => {
  const found = (await listPanes(run)).find((p) => p.pane_id === pane);
  if (!found) return `pane ${pane} not found`;
  if (!found.agent) return `pane ${pane} runs no agent (shell or stopped)`;
  if (!READY.has(found.agent_status ?? "")) return `pane ${pane} agent is ${found.agent_status ?? "unknown"}${found.agent_status === "blocked" ? " (approval or question open)" : ""}`;
  const line = inputLine(await readScreen(run, pane));
  if (line === null) return `pane ${pane} shows no input line`;
  if (line) return `pane ${pane} input line is not empty`;
  return null;
};

export type SendResult = { readonly ok: boolean; readonly id: string; readonly reason?: string };

export const messageId = (now: number, random: () => number = Math.random): string =>
  `m${now.toString(36)}${Math.floor(random() * 36 ** 3).toString(36).padStart(3, "0")}`;

export const ackOf = (id: string): string => `ACK ${id}`;
export const ackSeen = (screen: string, id: string): boolean => screen.split("\n").some((l) => l.includes(ackOf(id)) && !l.includes(`[msg:${id}]`));

// Checks the target first, sends once with a unique id, and re-reads instead of pressing Enter blindly:
// at most one extra Enter, and only while the agent is still in a state that takes input.
export const sendVerified = async (run: Runner, clock: Clock, pane: string, text: string): Promise<SendResult> => {
  if (/`|\$\(/.test(text)) throw new UnsafeTextError("refusing to send text containing a backtick or $(");
  const id = messageId(clock.now());
  const unsafe = await unsafeTarget(run, pane);
  if (unsafe) return { ok: false, id, reason: unsafe };
  const body = `${text} [msg:${id}]`;
  if ((await run(["herdr", "pane", "send-text", pane, body])).code !== 0) return { ok: false, id, reason: "send-text failed" };
  await run(["herdr", "pane", "send-keys", pane, "enter"]);
  const probe = body.slice(0, 24);
  let retried = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    await clock.sleep(700);
    if (!(inputLine(await readScreen(run, pane)) ?? "").includes(probe)) return { ok: true, id };
    if (retried) continue;
    const unsafeNow = await unsafeTarget(run, pane).then((r) => (r?.includes("input line is not empty") ? null : r));
    if (unsafeNow) return { ok: false, id, reason: `text left on the input line; ${unsafeNow}` };
    await run(["herdr", "pane", "send-keys", pane, "enter"]);
    retried = true;
  }
  return { ok: false, id, reason: "text still on the input line" };
};
