import { describe, expect, it, vi } from "vitest";

vi.mock("@fizz/hooks", () => ({ sqliteStorage: () => undefined }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const { selectedBytes } = await import("./scans");

describe("selectedBytes", () => {
  const result = {
    id: "temp",
    bytes: 100,
    count: 3,
    largest: [
      { path: "a", scanRoot: "r", bytes: 60 },
      { path: "b", scanRoot: "r", bytes: 30 },
      { path: "c", scanRoot: "r", bytes: 10 },
    ],
  };

  it("is everything a scan found, minus what is unticked", () => {
    expect(selectedBytes(undefined)).toBe(0);
    expect(selectedBytes({ status: "scanned", result, excluded: [] })).toBe(100);
    expect(selectedBytes({ status: "scanned", result, excluded: ["a", "c"] })).toBe(30);
  });
});
