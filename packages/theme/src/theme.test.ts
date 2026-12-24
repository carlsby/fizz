import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { APP_COLORS } from ".";

const css = readFileSync(new URL("../theme.css", import.meta.url), "utf8");
const svg = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

test("the app colours match the logos", () => {
  assert.match(svg("apps/noot/public/noot.svg"), new RegExp(APP_COLORS.noot, "i"));
  assert.match(svg("apps/bloop/public/bloop.svg"), new RegExp(APP_COLORS.bloop, "i"));
  assert.match(svg("apps/ploof/public/ploof.svg"), new RegExp(APP_COLORS.ploof, "i"));
  assert.match(svg("public/fizz.svg"), new RegExp(APP_COLORS.fizz, "i"));
});

test("the dark theme sets every colour the light theme sets", () => {
  const names = (block: string) => [...block.matchAll(/--([\w-]+):/g)].map((m) => m[1]);
  const light = /:root \{([^}]*)\}/.exec(css)?.[1] ?? "";
  const dark = /:root\[data-theme="dark"\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
  // Fonts, radius and the derived accent colours are the same in both.
  const same = new Set(["font-ui", "font-mono", "accent", "accent-soft", "accent-line", "radius"]);
  const missing = names(light).filter((name) => !same.has(name!) && !names(dark).includes(name));
  assert.deepEqual(missing, []);
});

test("every colour has a Tailwind name", () => {
  const theme = /@theme inline \{([^}]*)\}/.exec(css)?.[1] ?? "";
  for (const name of ["bg", "panel", "line", "text", "muted", "accent", "danger"])
    assert.match(theme, new RegExp(`--color-${name}: var\\(--${name}\\);`));
});
