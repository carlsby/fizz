import { describe, expect, it } from "vitest";
import { MONO_FONTS, UI_FONTS } from "./fonts";

describe("font lists", () => {
  it("have unique names and stacks with a fallback", () => {
    for (const fonts of [UI_FONTS, MONO_FONTS]) {
      expect(new Set(fonts.map((f) => f.name)).size).toBe(fonts.length);
      for (const f of fonts) expect(f.css).toMatch(/(sans-serif|monospace)$/);
    }
  });
});
