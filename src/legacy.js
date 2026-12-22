import TurndownService from "turndown";
import { keepIds, prepareBackup } from "./data.js";
import { escapeMarkdown } from "./richtext.js";

export function readNeDB(text = "") {
  const records = new Map();
  for (const [index, line] of text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .entries()) {
    if (!line.trim()) continue;
    let item;
    try {
      item = JSON.parse(line);
    } catch {
      throw new Error(`Ogiltig databasrad ${index + 1}. Importen avbröts.`);
    }
    if (!item._id) continue;
    if (item.$$deleted) records.delete(item._id);
    else records.set(item._id, item);
  }
  return [...records.values()];
}

const markdown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
markdown.addRule("strike", { filter: ["s", "del"], replacement: (text) => `~~${text}~~` });
const timestamp = (value) => {
  const date = value?.$$date ?? value;
  const n = typeof date === "number" ? date : Date.parse(date);
  return Number.isFinite(n) && n >= 0 ? n : Date.now();
};
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decode = (text) => text.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, e) => entities[e]);
markdown.escape = escapeMarkdown;
const plain = (text) => decode(text).split(/\r?\n/).map(escapeMarkdown).join("\n");
const ordered = (items) => [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
// The old Noot listed unfinished tasks first, then finished ones, each in their own order.
const taskOrder = (items) =>
  ordered(items).sort((a, b) => Number(!!a.completed) - Number(!!b.completed));
const clip = (text, max) =>
  [...text].length > max ? [...text].slice(0, max - 1).join("") + "…" : text;

function drawing(strokes) {
  const list = typeof strokes === "string" ? JSON.parse(strokes || "[]") : strokes || [];
  if (!Array.isArray(list)) throw new Error("Ritningen har ett okänt format.");
  if (!list.length) return "";
  let maxX = 600,
    maxY = 400,
    minX = 0,
    minY = 0;
  const safeColor = (c) =>
    /^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i.test(c || "") ? c : "#222222";
  // The old Noot drew on a dark canvas, so light strokes get a dark background.
  const light = (c) => {
    const h = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(c)?.[1];
    if (!h) return /^white$/i.test(c);
    const v =
      h.length === 3
        ? [...h].map((x) => parseInt(x + x, 16))
        : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255 > 0.75;
  };
  const pens = list.filter((s) => s.drawMode !== false).map((s) => safeColor(s.strokeColor));
  const background = pens.length && pens.every(light) ? "#1e1f24" : "#ffffff";
  const paths = list
    .map((stroke) => {
      const points = (stroke.paths || []).filter(
        (p) => Number.isFinite(p.x) && Number.isFinite(p.y),
      );
      for (const p of points) {
        maxX = Math.max(maxX, p.x + 20);
        maxY = Math.max(maxY, p.y + 20);
        minX = Math.min(minX, p.x - 20);
        minY = Math.min(minY, p.y - 20);
      }
      const width = Math.min(1000, Math.max(1, Number(stroke.strokeWidth) || 3));
      const color = stroke.drawMode === false ? background : safeColor(stroke.strokeColor);
      if (!points.length) return "";
      return `<path d="${points.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ")}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}"><rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="${background}"/>${paths}</svg>`;
  return `![Importerad ritning](data:image/svg+xml;base64,${btoa(svg)})`;
}

export function convertLegacy(files) {
  if (files["categories.db"] == null || files["tasks.db"] == null)
    throw new Error(
      "Välj categories.db och tasks.db samt folders.db och paintings.db om de finns i Noot_save.",
    );
  const originalFolders = ordered(readNeDB(files["folders.db"]));
  const categories = ordered(readNeDB(files["categories.db"]));
  const tasks = ordered(readNeDB(files["tasks.db"]));
  const paintings = readNeDB(files["paintings.db"]);
  const folderIds = new Set(originalFolders.map((f) => f._id));
  const folderName = (f, seen = new Set()) => {
    if (seen.has(f._id)) throw new Error("Mapparna innehåller en cirkelreferens.");
    seen.add(f._id);
    const parent = originalFolders.find((p) => p._id === f.parentId);
    return parent ? `${folderName(parent, seen)} / ${f.name}` : f.name;
  };
  const folders = originalFolders.map((f) => ({
    id: `legacy-folder-${f._id}`,
    name: clip(folderName(f).trim() || "Namnlös mapp", 80),
  }));
  const categoryIds = new Set(categories.map((c) => c._id));
  const orphans = tasks.filter((t) => !categoryIds.has(t.categoryId));
  if (orphans.length)
    categories.push({ _id: "unfiled-recovered", name: "Återställda anteckningar" });
  const notes = categories.map((category) => {
    const entries = taskOrder(
      category._id === "unfiled-recovered"
        ? orphans
        : tasks.filter((t) => t.categoryId === category._id),
    );
    const body = entries
      .map((t) => {
        // The old Noot showed the text as HTML. Without tags, entities are decoded and
        // Markdown characters escaped, so the text looks the way it used to.
        const text = /<\/?[a-z][^>]*>/i.test(t.text || "")
          ? markdown.turndown((t.text || "").replace(/\r?\n/g, "<br>"))
          : plain(t.text || "");
        return `- [${t.completed ? "x" : " "}] ${text.replace(/\n/g, "\n  ")}`;
      })
      .join("\n\n");
    return {
      id: `legacy-note-${category._id}`,
      title: clip(category.name || "Namnlös anteckning", 300),
      body,
      folder_id: folderIds.has(category.folderId) ? `legacy-folder-${category.folderId}` : null,
      favorite: false,
      trashed: false,
      created_at: timestamp(category.createdAt),
      updated_at: timestamp(category.updatedAt),
    };
  });
  for (const painting of paintings)
    notes.push({
      id: `legacy-drawing-${painting._id}`,
      title: clip(painting.name || "Ritning", 300),
      body: drawing(painting.strokes),
      folder_id: null,
      favorite: false,
      trashed: false,
      created_at: timestamp(painting.createdAt),
      updated_at: timestamp(painting.updatedAt),
    });
  return { version: 2, folders, notes };
}

export function onlyNewLegacy(imported, existing) {
  return {
    ...imported,
    folders: imported.folders.filter((f) => !existing.folders.some((x) => x.id === f.id)),
    notes: imported.notes.filter((n) => !existing.notes.some((x) => x.id === n.id)),
  };
}

// Converts the old NeDB files, validates everything and keeps the stable legacy
// ids, so importing again only adds what is missing.
export function prepareLegacyImport(files, existing) {
  const lower = Object.fromEntries(
    Object.entries(files).map(([name, text]) => [name.toLowerCase(), text]),
  );
  const validated = prepareBackup(convertLegacy(lower), keepIds);
  return onlyNewLegacy(validated, existing);
}
