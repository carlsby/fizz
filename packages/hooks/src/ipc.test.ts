import { beforeEach, expect, it, vi } from "vitest";

const calls: [string, unknown][] = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, args?: unknown) => {
    calls.push([cmd, args]);
    return null;
  }),
}));

import { history, kv } from "./ipc";

beforeEach(() => {
  calls.length = 0;
});

it("calls fizz-core's commands with their argument names", async () => {
  await kv.get("a");
  await kv.set("a", "1");
  await kv.remove("a");
  await history.add("dns", "example.com", { n: 1 }, 50);
  await history.list("dns", 10);
  await history.delete(3);
  await history.clear();
  await history.stats();
  expect(calls).toEqual([
    ["kv_get", { key: "a" }],
    ["kv_set", { key: "a", value: "1" }],
    ["kv_remove", { key: "a" }],
    ["history_add", { kind: "dns", title: "example.com", payload: { n: 1 }, keep: 50 }],
    ["history_list", { kind: "dns", limit: 10 }],
    ["history_delete", { id: 3 }],
    ["history_clear", { kind: undefined }],
    ["history_stats", undefined],
  ]);
});
