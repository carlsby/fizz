/**
 * Monaco is bundled locally (no CDN) — required for an offline, local-first app.
 */
import * as monaco from "monaco-editor";
import { loader } from "@monaco-editor/react";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import JsonWorker from "monaco-editor/language/json/json.worker?worker";

(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    if (label === "json") return new JsonWorker();
    return new EditorWorker();
  },
};

loader.config({ monaco });

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function hex(c: string) {
  // Normalizes color-mix / rgb output to #rrggbb for Monaco.
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.fillStyle = c;
  return ctx.fillStyle as string;
}

/** (Re)defines the Bloop editor themes from the active CSS tokens. */
export function applyMonacoTheme(dark: boolean) {
  const accent = hex(cssVar("--accent"));
  const bg = hex(cssVar("--panel"));
  const line = hex(cssVar("--line"));
  const text = hex(cssVar("--text"));
  const subtle = hex(cssVar("--subtle"));
  const sunken = hex(cssVar("--sunken"));
  monaco.editor.defineTheme("bloop", {
    base: dark ? "vs-dark" : "vs",
    inherit: true,
    rules: [
      { token: "string.key.json", foreground: dark ? "7dd3c8" : "0b6f67" },
      { token: "string.value.json", foreground: dark ? "e6c07b" : "9a5b12" },
      { token: "number", foreground: dark ? "b5a1ff" : "6b45c4" },
      { token: "keyword", foreground: accent.replace("#", "") },
      { token: "keyword.json", foreground: dark ? "f08ba6" : "b23a64" },
    ],
    colors: {
      "editor.background": bg,
      "editor.foreground": text,
      "editorLineNumber.foreground": subtle + "99",
      "editorLineNumber.activeForeground": text,
      "editor.lineHighlightBackground": sunken,
      "editor.lineHighlightBorder": "#00000000",
      "editorCursor.foreground": accent,
      "editor.selectionBackground": accent + "40",
      "editor.inactiveSelectionBackground": accent + "22",
      "editorIndentGuide.background1": line,
      "editorWidget.background": bg,
      "editorWidget.border": line,
      "editorGutter.background": bg,
      "scrollbarSlider.background": subtle + "33",
      "scrollbarSlider.hoverBackground": subtle + "55",
      focusBorder: accent + "00",
      "diffEditor.insertedTextBackground": dark ? "#2ea04326" : "#2ea0431f",
      "diffEditor.removedTextBackground": dark ? "#f8514926" : "#f851491f",
    },
  });
  monaco.editor.setTheme("bloop");
}

// Theme on first load, then follow theme/accent changes broadcast by app/theme.ts.
applyMonacoTheme(document.documentElement.dataset.theme === "dark");
window.addEventListener("bloop:theme", () =>
  applyMonacoTheme(document.documentElement.dataset.theme === "dark"),
);

export { monaco };
