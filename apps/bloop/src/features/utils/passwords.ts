/** Cryptographically secure password generation (Web Crypto, rejection sampling — no modulo bias). */

export interface PasswordOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  /** Leave out characters that are easy to confuse: I l 1 O 0 o. */
  excludeAmbiguous: boolean;
}

const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/~",
} as const;
const AMBIGUOUS = /[Il1O0o]/g;

/** Uniform random integer in [0, max). */
export function randomInt(max: number): number {
  if (max <= 0 || max > 2 ** 32) throw new RangeError("max out of range");
  const limit = Math.floor(2 ** 32 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const value = buf[0] ?? 0;
    if (value < limit) return value % max;
  }
}

export function charsets(o: PasswordOptions): string[] {
  return (["lower", "upper", "digits", "symbols"] as const)
    .filter((k) => o[k])
    .map((k) => (o.excludeAmbiguous ? SETS[k].replace(AMBIGUOUS, "") : SETS[k]));
}

/** Contains at least one character from every selected set, in random positions. */
export function generatePassword(o: PasswordOptions): string {
  const sets = charsets(o);
  if (!sets.length) return "";
  const length = Math.max(o.length, sets.length);
  const all = sets.join("");
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < length) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function generatePin(length: number): string {
  return Array.from({ length }, () => SETS.digits[randomInt(10)]).join("");
}

/** Entropy in bits for a uniformly random string. */
export const entropyBits = (alphabet: number, length: number) =>
  alphabet > 1 ? length * Math.log2(alphabet) : 0;

export function strength(bits: number): { label: string; level: 0 | 1 | 2 | 3 } {
  if (bits < 50) return { label: "Weak", level: 0 };
  if (bits < 80) return { label: "Fair", level: 1 };
  if (bits < 110) return { label: "Strong", level: 2 };
  return { label: "Very strong", level: 3 };
}
