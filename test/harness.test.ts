import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { done, dutyTick, mergeGate, ready, Refusal, report, review, send, startLane, verifyLocally } from "../src/harness.ts";
import { World } from "./fake.ts";

function setup() {
  const w = new World();
  const d = w.deps();
  const lead = w.addPane("w1:p1", "idle");
  d.store.setRole("lead", "w1:p1");
  const brief = join(d.store.root, "brief.md");
  writeFileSync(brief, "Fix the flaky login test.");
  return { w, d, lead, brief };
}

describe("lanes", () => {
  test("start opens a tab, launches omo with the brief, and tells the lead", async () => {
    const { w, d, lead, brief } = setup();
    const lane = await startLane(d, "fix-login", brief, { workspace: "w1" });
    const pane = w.panes.get(lane.paneId)!;
    expect(pane.ran[0]).toStartWith("omo 'Read your brief at ");
    expect(await Bun.file(lane.brief).text()).toContain("ddolmeng ready fix-login --text");
    expect(lead.received).toEqual([`[START fix-login] lane opened in ${lane.paneId}`]);
    await expect(startLane(d, "fix-login", brief, { workspace: "w1" })).rejects.toThrow(Refusal);
  });

  test("ready requires evidence, then reaches the lead; done closes only a ready lane", async () => {
    const { w, d, lead, brief } = setup();
    const lane = await startLane(d, "fix-login", brief, { workspace: "w1" });
    await expect(done(d, "fix-login")).rejects.toThrow("not ready");
    await expect(ready(d, "fix-login", "fixed", [])).rejects.toThrow("evidence");
    await ready(d, "fix-login", "fixed", ["https://github.com/o/r/pull/1"]);
    expect(lead.received.at(-1)).toBe("[READY fix-login] fixed\nevidence: https://github.com/o/r/pull/1");
    await done(d, "fix-login");
    expect(w.panes.has(lane.paneId)).toBe(false);
    expect(d.store.lane("fix-login")!.status).toBe("done");
  });
});

describe("pane messaging", () => {
  test("a busy lead is never interrupted: messages queue and arrive as one batch when it goes idle", async () => {
    const { d, lead, brief } = setup();
    await startLane(d, "a-lane", brief, { workspace: "w1" });
    lead.received.length = 0;
    lead.status = "working";
    await report(d, "a-lane", "tests red, investigating");
    expect(await send(d, "lead", "second note", "a-lane")).toBe("QUEUED");
    expect(lead.received).toEqual([]);
    lead.status = "idle";
    const events = await dutyTick(d);
    expect(events).toContainEqual({ pane: "w1:p1", action: "flushed" });
    expect(lead.received).toHaveLength(1);
    expect(lead.received[0]).toContain("2 messages arrived while you were busy");
    expect(lead.received[0]).toContain("[REPORT a-lane] tests red, investigating");
    expect(lead.received[0]).toContain("second note");
  });

  test("unknown targets are refused instead of guessed", async () => {
    const { d } = setup();
    await expect(send(d, "nobody", "hi", "cli")).rejects.toThrow("unknown target");
  });
});

describe("duty loop", () => {
  test("nudges an idle lane at 10 and 20 minutes, escalates at 40, and ignores WAITING lanes", async () => {
    const { w, d, lead, brief } = setup();
    const lane = await startLane(d, "quiet", brief, { workspace: "w1" });
    const pane = w.panes.get(lane.paneId)!;
    pane.status = "idle";
    const at = async (min: number) => { w.clock = lane.createdAt + min * 60_000; return dutyTick(d); };
    expect(await at(5)).toEqual([]);
    expect(await at(10)).toContainEqual({ lane: "quiet", action: "nudge-1" });
    expect(pane.received.at(-1)).toContain("idle for 10 minutes");
    expect(await at(15)).toEqual([]);
    expect(await at(20)).toContainEqual({ lane: "quiet", action: "nudge-2" });
    expect(await at(40)).toContainEqual({ lane: "quiet", action: "escalated" });
    expect(lead.received.at(-1)).toContain("[ESCALATE quiet]");
    expect(await at(90)).toEqual([]);

    const waiting = await startLane(d, "blocked-on-ci", brief, { workspace: "w1" });
    w.panes.get(waiting.paneId)!.status = "idle";
    await report(d, "blocked-on-ci", "WAITING: CI", "waiting");
    w.clock += 60 * 60_000;
    expect((await dutyTick(d)).filter((e) => e.lane === "blocked-on-ci")).toEqual([]);
  });

  test("a working lane counts as activity; a vanished pane is reported LOST", async () => {
    const { w, d, lead, brief } = setup();
    const lane = await startLane(d, "busy", brief, { workspace: "w1" });
    w.panes.get(lane.paneId)!.status = "working";
    w.clock += 30 * 60_000;
    expect(await dutyTick(d)).toEqual([]);
    expect(d.store.lane("busy")!.lastActivityAt).toBe(w.clock);
    w.panes.delete(lane.paneId);
    expect(await dutyTick(d)).toContainEqual({ lane: "busy", action: "lost" });
    expect(lead.received.at(-1)).toContain("[LOST busy]");
  });
});

describe("review + merge gate", () => {
  const head = "a".repeat(40);
  function gh(w: World, checks: unknown[]) {
    w.gh = (argv) => {
      if (argv[1] === "view") return { code: 0, stdout: JSON.stringify({ headRefOid: head }) };
      // real gh prints nothing on stdout and reports "no checks" on stderr with a non-zero exit
      if (argv[1] === "checks") {
        return checks.length === 0
          ? { code: 1, stdout: "", stderr: "no checks reported on the 'feat/x' branch" }
          : { code: 0, stdout: JSON.stringify(checks) };
      }
      if (argv[1] === "merge") return { code: 0, stdout: "" };
      return { code: 1, stdout: "" };
    };
  }

  test("merge is refused without a receipt, with an empty check list, with red checks; allowed at CLEAR + green", async () => {
    const { w, d } = setup();
    gh(w, []);
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("no review receipt");
    w.reviewer = () => ({ code: 0, stdout: "HIGH src/a.ts:3 ...\nVERDICT: BLOCK" });
    expect((await review(d, "o/r#7")).verdict).toBe("BLOCK");
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("is BLOCK");
    w.reviewer = () => ({ code: 0, stdout: "no findings\nVERDICT: CLEAR" });
    await review(d, "o/r#7", "some/model");
    expect(d.store.receipt("o/r#7", head)!.model).toBe("some/model");
    // an empty check list on its own still never merges
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("no local evidence");
    gh(w, [{ name: "test", bucket: "fail" }, { name: "lint", bucket: "pass" }]);
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("test=fail");
    gh(w, [{ name: "test", bucket: "skipping" }]);
    await expect(mergeGate(d, "o/r#7")).rejects.toThrow("every check was skipped");
    gh(w, [{ name: "test", bucket: "pass" }, { name: "docs", bucket: "skipping" }]);
    expect(await mergeGate(d, "o/r#7")).toBe(`MERGED o/r#7 head=${head}`);
    expect(w.calls.at(-1)!.argv).toContain("--match-head-commit");
  });

  test("with no checks, merge needs local evidence recorded at the exact head", async () => {
    const { w, d } = setup();
    gh(w, []);
    await review(d, "o/r#9");
    await expect(mergeGate(d, "o/r#9")).rejects.toThrow("no local evidence");

    // evidence recorded against another head is not evidence for this one
    d.store.saveVerify({ pr: "o/r#9", sha: "b".repeat(40), ok: true, command: "bun test", at: 1, output: "" });
    await expect(mergeGate(d, "o/r#9")).rejects.toThrow("no local evidence");

    // a failing run is recorded and refused, never silently dropped
    w.runner = () => ({ code: 1, stdout: "2 fail" });
    expect((await verifyLocally(d, "o/r#9", ["bun", "test"])).ok).toBe(false);
    await expect(mergeGate(d, "o/r#9")).rejects.toThrow("failed: bun test");

    // a passing run at this head is accepted in place of green checks
    w.runner = () => ({ code: 0, stdout: "69 pass" });
    const r = await verifyLocally(d, "o/r#9", ["bun", "test"]);
    expect([r.ok, r.sha]).toEqual([true, head]);
    expect(await mergeGate(d, "o/r#9")).toBe(`MERGED o/r#9 head=${head} (local evidence: bun test)`);
    expect(w.calls.at(-1)!.argv).toContain("--match-head-commit");

    // merges as a merge commit by default; --squash is opt-in
    expect(w.calls.at(-1)!.argv).toContain("--merge");
    expect(w.calls.at(-1)!.argv).not.toContain("--squash");
    await mergeGate(d, "o/r#9", { method: "squash" });
    expect(w.calls.at(-1)!.argv).toContain("--squash");

    // red checks still win over local evidence when CI does report
    gh(w, [{ name: "test", bucket: "fail" }]);
    await expect(mergeGate(d, "o/r#9")).rejects.toThrow("test=fail");
  });

  test("a gh failure is never mistaken for a repository without checks", async () => {
    const { w, d } = setup();
    gh(w, []);
    await review(d, "o/r#9");
    await verifyLocally(d, "o/r#9", ["bun", "test"]);
    // sanity: a genuine "no checks reported" still opens the local-evidence path
    expect(await mergeGate(d, "o/r#9", { dryRun: true })).toContain("MERGE_OK");

    // an empty JSON array is also a known-good "none"
    const base = w.gh;
    w.gh = (argv) => (argv[1] === "checks" ? { code: 0, stdout: "[]" } : base(argv));
    expect(await mergeGate(d, "o/r#9", { dryRun: true })).toContain("MERGE_OK");

    // but a broken gh is not evidence of anything
    for (const broken of [
      { code: 1, stdout: "", stderr: "gh: Bad credentials (HTTP 401)" },
      { code: 0, stdout: "not json at all" },
    ]) {
      w.gh = (argv) => (argv[1] === "checks" ? broken : base(argv));
      await expect(mergeGate(d, "o/r#9")).rejects.toThrow("could not read checks");
    }
  });

  test("verify refuses unless the working tree is exactly the PR head and clean", async () => {
    const { w, d } = setup();
    gh(w, []);

    w.gitHead = "c".repeat(40);
    await expect(verifyLocally(d, "o/r#9", ["bun", "test"])).rejects.toThrow("not the PR head");
    expect(d.store.verify("o/r#9", head)).toBeUndefined();

    w.gitHead = head;
    w.gitDirty = " M src/a.ts";
    await expect(verifyLocally(d, "o/r#9", ["bun", "test"])).rejects.toThrow("uncommitted changes");
    expect(d.store.verify("o/r#9", head)).toBeUndefined();

    // the tree moving under the command is caught after the run too
    w.gitDirty = "";
    w.runner = () => { w.gitHead = "d".repeat(40); return { code: 0, stdout: "" }; };
    await expect(verifyLocally(d, "o/r#9", ["bun", "test"])).rejects.toThrow("after the run");
    expect(d.store.verify("o/r#9", head)).toBeUndefined();
  });

  test("the CLI splits -- so command flags reach the runner, and --squash reaches gh", async () => {
    const { w, d } = setup();
    gh(w, []);
    await review(d, "o/r#9");
    let seen: readonly string[] = [];
    w.runner = (_cmd, argv) => { seen = argv; return { code: 0, stdout: "" }; };

    expect(await main(["verify", "o/r#9", "--", "bun", "test", "--bail"], d)).toBe(0);
    expect(seen).toEqual(["test", "--bail"]);
    expect(d.store.verify("o/r#9", head)!.command).toBe("bun test --bail");

    expect(await main(["merge", "o/r#9", "--squash"], d)).toBe(0);
    expect(w.calls.at(-1)!.argv).toContain("--squash");
  });

  test("verifyLocally refuses an empty command", async () => {
    const { d } = setup();
    await expect(verifyLocally(d, "o/r#9", [])).rejects.toThrow("give the command after --");
  });

  test("a reviewer without a VERDICT line writes no receipt", async () => {
    const { w, d } = setup();
    gh(w, []);
    w.reviewer = () => ({ code: 0, stdout: "looks fine I guess" });
    await expect(review(d, "o/r#8")).rejects.toThrow("no VERDICT");
    expect(d.store.receipt("o/r#8", head)).toBeUndefined();
  });
});
