import { t } from ".";

// Counted words, with the singular for one in every language.
export const countNotes = (n: number) => (n === 1 ? t("1 note") : t("{n} notes", { n }));
export const countFolders = (n: number) => (n === 1 ? t("1 folder") : t("{n} folders", { n }));
export const countMatches = (n: number) => (n === 1 ? t("1 match") : t("{n} matches", { n }));
export const countWords = (n: number) => (n === 1 ? t("1 word") : t("{n} words", { n }));
export const countCharacters = (n: number) =>
  n === 1 ? t("1 character") : t("{n} characters", { n });
