import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = new Map<string, string>();
vi.mock("./ipc", () => ({
  dbApi: {
    kvGet: vi.fn(async (k: string) => db.get(k) ?? null),
    kvSet: vi.fn(async (k: string, v: string) => {
      db.set(k, v);
    }),
    kvRemove: vi.fn(async (k: string) => {
      db.delete(k);
    }),
  },
}));

import { dbApi } from "./ipc";
import { flushStorage, sqliteStorage } from "./storage";

describe("sqliteStorage", () => {
  beforeEach(() => {
    db.clear();
    vi.useFakeTimers();
    vi.mocked(dbApi.kvSet).mockClear();
  });
  afterEach(async () => {
    await flushStorage();
    vi.useRealTimers();
  });

  it("debounces writes and only stores the last value", async () => {
    const s = sqliteStorage<{ n: number }>();
    for (let n = 0; n < 10; n++) s.setItem("k", { state: { n }, version: 0 });
    expect(dbApi.kvSet).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(dbApi.kvSet).toHaveBeenCalledTimes(1);
    expect(JSON.parse(db.get("k")!).state.n).toBe(9);
  });

  it("reads a pending value before it is written", async () => {
    const s = sqliteStorage<{ n: number }>();
    s.setItem("k", { state: { n: 1 }, version: 0 });
    expect((await s.getItem("k"))?.state.n).toBe(1);
  });

  it("flushes pending writes immediately", async () => {
    const s = sqliteStorage<{ n: number }>();
    s.setItem("a", { state: { n: 1 }, version: 0 });
    s.setItem("b", { state: { n: 2 }, version: 0 });
    await flushStorage();
    expect(db.size).toBe(2);
    await vi.advanceTimersByTimeAsync(500);
    expect(dbApi.kvSet).toHaveBeenCalledTimes(2);
  });

  it("removing cancels a pending write", async () => {
    const s = sqliteStorage<{ n: number }>();
    s.setItem("k", { state: { n: 1 }, version: 0 });
    await s.removeItem("k");
    await vi.advanceTimersByTimeAsync(500);
    expect(db.has("k")).toBe(false);
  });
});
