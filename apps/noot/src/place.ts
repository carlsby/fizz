// Remembers where you were, so that Noot opens in the same place next time.
import type { Folder, Note, Place, StoredPlace } from "./types";

const KEY = "noot-next.place";

export function readPlace(storage: Pick<Storage, "getItem"> = localStorage): StoredPlace {
  try {
    const place: unknown = JSON.parse(storage.getItem(KEY) ?? "null");
    return place && typeof place === "object" ? (place as StoredPlace) : {};
  } catch {
    return {};
  }
}

export function writePlace(place: StoredPlace, storage: Pick<Storage, "setItem"> = localStorage) {
  storage.setItem(KEY, JSON.stringify(place));
}

// Turns a remembered place into one that still exists. Folders and notes may have been
// deleted or replaced since, and then the newest note among all notes is used.
export function resolvePlace(
  place: StoredPlace,
  { folders, notes }: { folders: Folder[]; notes: Note[] },
  views: readonly string[],
): Place {
  const note = notes.find((n) => n.id === place.note);
  const stored = place.view;
  const known =
    stored !== undefined && (views.includes(stored) || folders.some((f) => f.id === stored));
  const view = known && (stored === "trash" || !note?.trashed) ? stored : "all";
  const usable = note && (view === "trash") === Boolean(note.trashed);
  return {
    view,
    note: usable ? note.id : (notes.find((n) => !n.trashed)?.id ?? null),
    editor: Boolean(usable && place.editor),
    scroll: usable ? Math.max(0, Number(place.scroll) || 0) : 0,
  };
}
