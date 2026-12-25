import { describe, expect, it, vi } from "vitest";

vi.mock("@fizz/hooks", () => ({ sqliteStorage: () => undefined }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const { recentPaths, selectedBytes } = await import("./scans");

describe("selectedBytes", () => {
  const result = {
    id: "temp",
    bytes: 100,
    count: 3,
    items: [
      { path: "a", scanRoot: "r", bytes: 60, kind: null, project: null, lastUsed: null },
      { path: "b", scanRoot: "r", bytes: 30, kind: null, project: null, lastUsed: null },
      { path: "c", scanRoot: "r", bytes: 10, kind: null, project: null, lastUsed: null },
    ],
  };

  it("is everything a scan found, minus what is unticked", () => {
    expect(selectedBytes(undefined)).toBe(0);
    expect(selectedBytes({ status: "scanned", result, excluded: [] })).toBe(100);
    expect(selectedBytes({ status: "scanned", result, excluded: ["a", "c"] })).toBe(30);
  });
});

describe("recentPaths", () => {
  it("leaves build folders of projects changed in the last 30 days unticked", () => {
    const now = 1_000_000_000_000;
    const day = 86_400_000;
    const item = (path: string, lastUsed: number | null) => ({
      path,
      scanRoot: "r",
      bytes: 1,
      kind: null,
      project: null,
      lastUsed,
    });
    const result = {
      id: "build-folders",
      bytes: 3,
      count: 3,
      items: [item("old", now - 90 * day), item("new", now - 3 * day), item("none", null)],
    };
    expect(recentPaths(result, now)).toEqual(["new"]);
  });
});
