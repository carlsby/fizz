import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n", () => ({
  locale: () => "en-US",
  t: (text: string, vars?: Record<string, unknown>) =>
    text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k])),
}));

const { formatBytes, formatPercent, relativeTime } = await import("./format");

describe("formatBytes", () => {
  it("picks the unit and keeps one decimal below 100", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(150 * 1024 * 1024)).toBe("150 MB");
    expect(formatBytes(1.25 * 1024 ** 3)).toBe("1.3 GB");
  });

  it("uses the language's decimal separator", () => {
    expect(formatBytes(1536, "sv-SE")).toBe("1,5 KB");
  });
});

describe("relativeTime", () => {
  const now = 1_000_000_000_000;
  it("says how long ago", () => {
    expect(relativeTime(now - 10_000, now)).toBe("just now");
    expect(relativeTime(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe("3 h ago");
    expect(relativeTime(now - 26 * 3_600_000, now)).toBe("yesterday");
    expect(relativeTime(now - 5 * 86_400_000, now)).toBe("5 days ago");
    expect(relativeTime(now - 90 * 86_400_000, now)).toBe("3 months ago");
    expect(relativeTime(now - 800 * 86_400_000, now)).toBe("2 years ago");
  });
});

describe("formatPercent", () => {
  it("rounds to whole percent and stays between 0 and 100", () => {
    expect(formatPercent(0.424)).toBe("42%");
    expect(formatPercent(1.2)).toBe("100%");
    expect(formatPercent(-1)).toBe("0%");
  });
});
