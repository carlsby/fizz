import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listApps } from "./app.ts";

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("listApps", () => {
  it("returns nothing when apps/ is missing", () => {
    expect(listApps(join(tmpdir(), "fizz-no-such-folder"))).toEqual([]);
  });

  it("lists folders with a Tauri backend, sorted", () => {
    const apps = mkdtempSync(join(tmpdir(), "fizz-apps-"));
    dirs.push(apps);
    mkdirSync(join(apps, "ploof", "src-tauri"), { recursive: true });
    mkdirSync(join(apps, "bloop", "src-tauri"), { recursive: true });
    mkdirSync(join(apps, "notes-only"));
    expect(listApps(apps)).toEqual(["bloop", "ploof"]);
  });
});
