/**
 * Helpers for each app's translation test. The app reads its own source files, for example with
 * import.meta.glob(..., { query: "?raw", eager: true }), and checks them against its dictionaries.
 */

/** Matches t("…") and captures the text. */
export const T_CALL = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;

/** Every text that pattern captures in the sources, with escapes such as \" resolved. */
export function textsIn(sources: Record<string, string>, pattern: RegExp = T_CALL): Set<string> {
  const found = new Set<string>();
  const global = new RegExp(
    pattern.source,
    pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
  );
  for (const text of Object.values(sources))
    for (const match of text.matchAll(global))
      if (match[1] !== undefined) found.add(JSON.parse(`"${match[1]}"`) as string);
  return found;
}

/** The texts that have no entry in dictionary, sorted. */
export function missingFrom(texts: Iterable<string>, dictionary: Record<string, string>): string[] {
  return [...texts].filter((text) => !(text in dictionary)).sort();
}

/** The entries whose translation does not have the same {placeholders} as the English text. */
export function placeholderMismatches(dictionary: Record<string, string>): string[] {
  const names = (s: string) =>
    [...s.matchAll(/\{(\w+)\}/g)]
      .map((m) => m[1])
      .sort()
      .join(",");
  return Object.entries(dictionary)
    .filter(([english, text]) => names(english) !== names(text))
    .map(([english]) => english);
}
