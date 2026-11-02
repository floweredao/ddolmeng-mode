import { realpathSync } from "node:fs";
import { resolve } from "node:path";

const HARNESS_ONLY_COMMANDS: ReadonlySet<string> = new Set(["up", "role", "start", "report", "ready", "duty", "review", "verify", "merge", "done", "status"]);
const MESSENGERS: ReadonlySet<string> = new Set(["slack", "telegram", "discord"]);

/**
 * Both CLIs are called `ddolmeng`. A command belongs to the harness when only the harness has it, or when it is
 * `send` to a role, lane or pane instead of a messenger. Everything else stays with Ddolmeng mode.
 */
export const isHarnessCommand = (argv: readonly string[]): boolean => {
  const [command, target] = argv;
  if (command === "send") return target !== undefined && !target.startsWith("--") && !MESSENGERS.has(target);
  return command !== undefined && HARNESS_ONLY_COMMANDS.has(command);
};

/** The harness entrypoint of the checkout this CLI lives in (skills/ddolmeng-mode/scripts/src/cli.ts -> src/cli.ts), through any bun link symlink. */
export const harnessCli = (cliPath: string): string => resolve(realpathSync(cliPath), "../../../../../src/cli.ts");
