import { useEffect } from "react";
import { useSettings, type ShortcutAction } from "@/stores/settings";

const CODE_KEYS: Record<string, string> = {
  Backquote: "`",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Semicolon: ";",
  Quote: "'",
  Backslash: "\\",
  IntlBackslash: "<",
  Space: "Space",
};

/** Converts a keyboard event into a layout-independent combo string like "Ctrl+Shift+K". */
export function comboFromEvent(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key)) return null;
  const codeKey = CODE_KEYS[e.code];
  let key: string;
  // Letters outside A–Z (å, ä, ö on a Swedish keyboard) keep their own name instead of the US key under them.
  if (e.key.length === 1 && /\p{L}/u.test(e.key) && !/^[a-z]$/i.test(e.key))
    key = e.key.toUpperCase();
  else if (e.code.startsWith("Key")) key = e.code.slice(3);
  else if (e.code.startsWith("Digit")) key = e.code.slice(5);
  else if (codeKey) key = codeKey;
  else key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Meta");
  parts.push(key);
  return parts.join("+");
}

export function formatCombo(combo: string) {
  return combo.split("+");
}

/** Global keyboard shortcuts, captured before editors/terminals see them. */
export function useShortcuts(handlers: Record<ShortcutAction, () => void>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("[data-shortcut-recorder]")) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      const map = useSettings.getState().shortcuts;
      const action = (Object.keys(map) as ShortcutAction[]).find(
        (a) => map[a] && map[a].toLowerCase() === combo.toLowerCase(),
      );
      if (action) {
        e.preventDefault();
        e.stopPropagation();
        handlers[action]();
      }
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [handlers]);
}
