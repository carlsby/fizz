import { describe, expect, it } from "vitest";
import {
  charsets,
  entropyBits,
  generatePassword,
  generatePin,
  randomInt,
  strength,
} from "./passwords";

const all = {
  length: 20,
  lower: true,
  upper: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: false,
};

describe("passwords", () => {
  it("respects length and includes every selected set", () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword(all);
      expect(p).toHaveLength(20);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[0-9]/);
      expect(p).toMatch(/[^a-zA-Z0-9]/);
    }
  });

  it("uses only selected characters and can drop ambiguous ones", () => {
    const p = generatePassword({
      ...all,
      length: 500,
      symbols: false,
      upper: false,
      excludeAmbiguous: true,
    });
    expect(p).toMatch(/^[a-z0-9]+$/);
    expect(p).not.toMatch(/[Il1O0o]/);
  });

  it("grows to fit one character per set and returns empty with no sets", () => {
    expect(generatePassword({ ...all, length: 2 })).toHaveLength(4);
    expect(
      generatePassword({ ...all, lower: false, upper: false, digits: false, symbols: false }),
    ).toBe("");
  });

  it("randomInt is in range and roughly uniform", () => {
    const counts = new Array(6).fill(0);
    for (let i = 0; i < 60000; i++) counts[randomInt(6)]++;
    for (const c of counts) expect(c).toBeGreaterThan(9000);
  });

  it("pins and entropy", () => {
    expect(generatePin(6)).toMatch(/^\d{6}$/);
    expect(Math.round(entropyBits(charsets(all).join("").length, 20))).toBe(129); // 87 characters × 20
    expect(strength(40).label).toBe("Weak");
    expect(strength(128).label).toBe("Very strong");
  });
});
