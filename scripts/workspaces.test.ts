import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workspacesWithScript } from "./workspaces.ts";

let base: string;

function workspace(path: string, scripts: Record<string, string>): void {
  mkdirSync(join(base, path), { recursive: true });
  writeFileSync(join(base, path, "package.json"), JSON.stringify({ name: path, scripts }));
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "fizz-workspaces-"));
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe("workspacesWithScript", () => {
  it("returns nothing for an empty repository", () => {
    expect(workspacesWithScript("typecheck", base)).toEqual([]);
  });

  it("finds apps and packages that define the script, sorted", () => {
    workspace("packages/ui", { typecheck: "tsc" });
    workspace("apps/noot", { test: "vitest" });
    workspace("apps/bloop", { typecheck: "tsc -b" });
    mkdirSync(join(base, "apps", "not-a-workspace"));
    expect(workspacesWithScript("typecheck", base)).toEqual(["apps/bloop", "packages/ui"]);
  });
});
