import { describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The installed CLI is executed directly by the PATH shim
// (~/.bun/bin/ddolmeng execs .../src/cli.ts), so losing the executable bit
// makes every ddolmeng command fail with exit 126.
describe("packaging", () => {
  test("the CLI entrypoint stays executable and keeps its shebang", () => {
    const cli = join(import.meta.dir, "..", "src", "cli.ts");
    expect(readFileSync(cli, "utf8").startsWith("#!")).toBe(true);
    expect(statSync(cli).mode & 0o111).toBeGreaterThan(0);
  });
});
