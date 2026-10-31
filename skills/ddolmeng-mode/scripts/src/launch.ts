import { fill } from "./config.ts";
import type { FlowDeps } from "./done-flow.ts";
import { readScreen } from "./panes.ts";
import { LANE_KEY, type Lane } from "./registry.ts";
import { iso } from "./run.ts";
import { doneSyntaxErrors } from "./signals.ts";

export type LaunchInput = {
  readonly key: string;
  readonly title: string;
  readonly brief: string;
  readonly done: string;
  readonly thread?: string;
  readonly model?: string;
  readonly cwd?: string;
};

export class LaunchError extends Error {}

const STARTUP_FAILURE = /Cannot find module|All fallback models failed|No API key|model_not_available|usage limit|rate limit|quota|Session crashed|unknown provider/i;

export const validateLaunch = async (deps: FlowDeps, input: LaunchInput): Promise<void> => {
  if (!LANE_KEY.test(input.key)) throw new LaunchError(`key must match ${LANE_KEY}`);
  if (await deps.registry.read(input.key)) throw new LaunchError(`lane ${input.key} is already registered`);
  const errors = doneSyntaxErrors(input.done);
  if (errors.length) throw new LaunchError(`Done line is not checkable: ${errors.join("; ")}`);
};

const FOOTER_HEAD = "## Lane footer (written by ddolmeng launch)";

export const footer = (lane: Lane, leadPane: string): string => [
  "",
  FOOTER_HEAD,
  `- Key: ${lane.key}. Work thread: ${lane.thread}.`,
  `- Done = ${lane.done}. The lane closes only when every signal reads back live.`,
  `- Report to the lead at each milestone: [REPORT] ${lane.key} | <milestone|blocker|question|done> | <what, with links>, sent to pane ${leadPane || "(lead pane)"} as an argv array, never a shell string.`,
  `- A [LEAD] line ending in [msg:ID] is from the lead: answer with a line reading ACK ID first, then act on it.`,
  `- When done: ddolmeng claim-done ${lane.key} --evidence "<merge SHA, closed issue, version>". See references/done-protocol.md.`,
  "",
].join("\n");

// A brief launched again (a relaunch after STARTUP_ERROR, or the same job under a new key) already carries
// a footer; two footers give the agent two keys and two Done lines. Only the footer's own heading and its
// "- " lines are dropped, so text added to the brief after the old footer stays.
export const withoutFooter = (brief: string): string => {
  const out: string[] = [];
  const lines = brief.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== FOOTER_HEAD) {
      out.push(lines[i] ?? "");
      continue;
    }
    while (lines[i + 1]?.startsWith("- ")) i++;
    if (out.at(-1) === "") out.pop();
  }
  return out.join("\n");
};

export const adoptLane = async (deps: FlowDeps, input: LaunchInput & { readonly pane: string }): Promise<Lane> => {
  await validateLaunch(deps, input);
  const lane: Lane = { key: input.key, title: input.title, thread: input.thread ?? "none", pane: input.pane, brief: input.brief, done: input.done, cwd: input.cwd ?? deps.config.defaultCwd, openedAt: iso(deps.clock) };
  await deps.registry.write(lane);
  return lane;
};

export const launchLane = async (deps: FlowDeps, input: LaunchInput): Promise<{ readonly lane: Lane; readonly startup: string }> => {
  await validateLaunch(deps, input);
  const model = input.model || deps.config.defaultModel;
  const cwd = input.cwd ?? deps.config.defaultCwd;
  const briefFile = Bun.file(input.brief);
  if (!(await briefFile.exists())) throw new LaunchError(`brief not found: ${input.brief}`);
  const draft: Lane = { key: input.key, title: input.title, thread: input.thread ?? "none", brief: input.brief, done: input.done, cwd, ...(model ? { model } : {}), openedAt: iso(deps.clock) };
  await Bun.write(input.brief, `${withoutFooter(await briefFile.text()).replace(/\s*$/, "")}\n${footer(draft, deps.config.leadPane)}`);
  const created = await deps.run(["herdr", "tab", "create", ...(deps.config.laneWorkspace ? ["--workspace", deps.config.laneWorkspace] : []), "--cwd", cwd, "--label", input.key, "--no-focus"]);
  if (created.code !== 0) throw new LaunchError(`herdr tab create failed: ${created.err || created.out}`);
  const made = (JSON.parse(created.out) as { result: { root_pane: { pane_id: string; tab_id?: string }; tab_id?: string } }).result;
  const pane = made.root_pane.pane_id;
  const tab = made.tab_id ?? made.root_pane.tab_id;
  const prompt = `${deps.config.launchKeywords}. Read and execute the lane brief at ${input.brief} in full. You are the ${input.key} lane; report as the brief's footer says.`;
  await deps.run(["herdr", "pane", "run", pane, agentArgv(deps.config.agentCommand, model, prompt).map(quoteForPane).join(" ")]);
  const lane: Lane = { ...draft, pane, ...(tab ? { tab } : {}) };
  await deps.registry.write(lane);
  await deps.clock.sleep(20_000);
  const bad = STARTUP_FAILURE.exec(await readScreen(deps.run, pane, 40));
  return { lane, startup: bad ? `STARTUP_ERROR ${input.key} ${pane}: ${bad[0]}` : `STARTUP_OK ${input.key} ${pane}` };
};

export const quoteForPane = (arg: string): string => (/^[\w./:@=-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`);

// With no model the agent picks its own default (and its fallback chain). A model given for a template
// without {model} is passed as --model before the prompt instead of being dropped.
export const agentArgv = (template: readonly string[], model: string, prompt: string): string[] => {
  const hasModel = template.some((part) => part.includes("{model}"));
  if (!model) {
    const out: string[] = [];
    for (let i = 0; i < template.length; i++) {
      const part = template[i] ?? "";
      if (part === "--model" && template[i + 1] === "{model}") { i++; continue; }
      if (part.includes("{model}")) continue;
      out.push(part);
    }
    return fill(out, { prompt });
  }
  if (hasModel) return fill(template, { model, prompt });
  const at = template.findIndex((part) => part.includes("{prompt}"));
  const withModel = at < 0 ? [...template, "--model", model] : [...template.slice(0, at), "--model", model, ...template.slice(at)];
  return fill(withModel, { prompt });
};
