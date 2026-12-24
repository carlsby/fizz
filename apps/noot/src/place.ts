// Remembers where you were, so that Noot opens in the same place next time.
const KEY = "noot-next.place";

export function readPlace(storage = localStorage) {
  try {
    const place = JSON.parse(storage.getItem(KEY));
    return place && typeof place === "object" ? place : {};
  } catch {
    return {};
  }
}

export function writePlace(place, storage = localStorage) {
  storage.setItem(KEY, JSON.stringify(place));
}

// Turns a remembered place into one that still exists. Folders and notes may have been
// deleted or replaced since, and then the newest note among all notes is used.
export function resolvePlace(place, { folders, notes }, views) {
  const note = notes.find((n) => n.id === place.note);
  const known = views.includes(place.view) || folders.some((f) => f.id === place.view);
  const view = known && (place.view === "trash" || !note?.trashed) ? place.view : "all";
  const usable = note && (view === "trash") === Boolean(note.trashed);
  return {
    view,
    note: usable ? note.id : (notes.find((n) => !n.trashed)?.id ?? null),
    editor: Boolean(usable && place.editor),
    scroll: usable ? Math.max(0, Number(place.scroll) || 0) : 0,
  };
}
