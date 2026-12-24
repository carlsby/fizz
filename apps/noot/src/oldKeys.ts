// Noot was called Noot Next, and stored its settings under keys that start with "noot-next.".
// They move to "noot." once, before anything reads them. A key that already exists is kept.
const OLD = "noot-next.";
const NEW = "noot.";

export function moveOldKeys(storage: Storage) {
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(OLD)) continue;
    const value = storage.getItem(key);
    const next = NEW + key.slice(OLD.length);
    if (value !== null && storage.getItem(next) === null) storage.setItem(next, value);
    storage.removeItem(key);
  }
}

if (typeof localStorage !== "undefined") moveOldKeys(localStorage);
