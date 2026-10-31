import { expect, test } from "bun:test";
import { join } from "node:path";

import { launchLane } from "../src/launch.ts";
import type { Runner } from "../src/run.ts";
import { depsFor, fakeClock, fakeRunner, newWorld, withState } from "./fakes.ts";

test("launching a brief again leaves one footer, for the newest lane, and keeps text added after the old one", async () => {
  const state = withState();
  try {
    const w = newWorld();
    const base = fakeRunner(w);
    let tabs = 0;
    const run: Runner = async (argv, opts) => {
      if (argv[0] === "herdr" && argv[1] === "tab" && argv[2] === "create") {
        tabs++;
        return { code: 0, out: JSON.stringify({ result: { tab_id: `w:t${tabs}`, root_pane: { pane_id: `w:p${tabs}` } } }), err: "" };
      }
      return base(argv, opts);
    };
    const deps = { ...depsFor(w, fakeClock(Date.parse("2026-10-31T12:00:00Z")), state.dir), run };
    const brief = join(state.dir, "brief.md");
    await Bun.write(brief, "Fix the login redirect loop.\n");

    await launchLane(deps, { key: "fix-login", title: "Fix login", brief, done: "closed acme/app#3" });
    await Bun.write(brief, `${await Bun.file(brief).text()}\nRESUME: continue from the handoff.\n`);
    await launchLane(deps, { key: "fix-login-2", title: "Fix login", brief, done: "closed acme/app#4" });

    const text = await Bun.file(brief).text();
    expect(text.split("## Lane footer (written by ddolmeng launch)").length - 1).toBe(1);
    expect(text).toContain("Key: fix-login-2.");
    expect(text).not.toContain("Key: fix-login.");
    expect(text).not.toContain("acme/app#3");
    expect(text).toContain("Fix the login redirect loop.");
    expect(text).toContain("RESUME: continue from the handoff.");
  } finally {
    state.done();
  }
});
