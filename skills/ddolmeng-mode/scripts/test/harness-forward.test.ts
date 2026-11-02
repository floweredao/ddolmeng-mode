import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { harnessCli, isHarnessCommand } from "../src/harness-forward.ts";

describe("harness forwarding", () => {
  test("harness-only commands go to the harness", () => {
    for (const c of ["up", "role", "start", "report", "ready", "duty", "review", "verify", "merge", "done", "status"]) {
      expect(isHarnessCommand([c, "x"])).toBe(true);
    }
  });

  test("Ddolmeng mode commands stay with Ddolmeng mode", () => {
    for (const c of ["launch", "adopt", "sync", "claim-done", "object-done", "close", "pause", "resume", "watch", "freshness", "can-launch", "presence", ""]) {
      expect(isHarnessCommand([c])).toBe(false);
    }
    expect(isHarnessCommand([])).toBe(false);
  });

  test("send splits on its target: messengers stay, roles, lanes and panes go to the harness", () => {
    expect(isHarnessCommand(["send", "discord", "--to", "1", "--text", "hi"])).toBe(false);
    expect(isHarnessCommand(["send", "slack", "--to", "C1", "--text", "hi"])).toBe(false);
    expect(isHarnessCommand(["send", "telegram", "--to", "1", "--text", "hi"])).toBe(false);
    expect(isHarnessCommand(["send", "--to", "1"])).toBe(false);
    expect(isHarnessCommand(["send"])).toBe(false);
    expect(isHarnessCommand(["send", "lead", "--text", "hi"])).toBe(true);
    expect(isHarnessCommand(["send", "w1:p1", "--text", "hi"])).toBe(true);
    expect(isHarnessCommand(["send", "fix-login", "--text", "hi"])).toBe(true);
  });

  test("the harness entrypoint resolves to the repo root cli, also through a bun link symlink", () => {
    const scripts = join(import.meta.dir, "..");
    const isHarness = (p: string) => readFileSync(p, "utf8").includes("a proactive multi-session harness on herdr + omo");
    expect(isHarness(harnessCli(join(scripts, "src", "cli.ts")))).toBe(true);
    const link = join(mkdtempSync(join(tmpdir(), "ddolmeng-link-")), "ddolmeng-mode-scripts");
    symlinkSync(scripts, link);
    expect(isHarness(harnessCli(join(link, "src", "cli.ts")))).toBe(true);
  });
});
