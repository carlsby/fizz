/**
 * The colour of each Fizz app's logo and icon. The hub uses them to tell the apps apart.
 * The interface colours are in theme.css.
 */
export const APP_COLORS = {
  noot: "#4668e8",
  bloop: "#0f9e90",
  ploof: "#e8643c",
  fizz: "#1e2130",
} as const;

export type AppName = keyof typeof APP_COLORS;

export * from "./fonts";
