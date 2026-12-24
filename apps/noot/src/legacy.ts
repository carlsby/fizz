// Import from Noot 1.x, which kept its lists in NeDB files in %APPDATA%\Noot\Noot_save.
import TurndownService from "turndown";
import { keepIds, prepareBackup } from "./data";
import { t } from "./i18n";
import { escapeMarkdown } from "./richtext";
import type { Backup, Folder, Note, Snapshot } from "./types";

/** The NeDB files by lowercase name, as text. */
export type LegacyFiles = Record<string, string | undefined>;

/** The fields Noot 1.x stored. Every one may be missing in an old file. */
interface LegacyRecord {
  _id: string;
  name?: string;
  text?: string;
  order?: number;
  completed?: boolean;
  parentId?: string;
  folderId?: string;
  categoryId?: string;
  strokes?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface Stroke {
  drawMode?: boolean;
  strokeColor?: string;
  strokeWidth?: unknown;
  paths?: { x: number; y: number }[];
}

/** Reads a NeDB file: one JSON record per line, where later lines update or delete earlier ones. */
export function readNeDB(text = ""): LegacyRecord[] {
  const records = new Map<string, LegacyRecord>();
  for (const [index, line] of text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .entries()) {
    if (!line.trim()) continue;
    let item: (LegacyRecord & { $$deleted?: boolean }) | null;
    try {
      item = JSON.parse(line) as (LegacyRecord & { $$deleted?: boolean }) | null;
    } catch {
      throw new Error(
        t("Invalid database line {line}. The import was stopped.", { line: index + 1 }),
      );
    }
    if (!item?._id) continue;
    if (item.$$deleted) records.delete(item._id);
    else records.set(item._id, item);
  }
  return [...records.values()];
}

const markdown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
markdown.addRule("strike", { filter: ["s", "del"], replacement: (text) => `~~${text}~~` });
markdown.escape = escapeMarkdown;

const timestamp = (value: unknown): number => {
  const date = (value as { $$date?: unknown } | null)?.$$date ?? value;
  const n = typeof date === "number" ? date : Date.parse(String(date));
  return Number.isFinite(n) && n >= 0 ? n : Date.now();
};
const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
};
const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, e: string) => entities[e] ?? "");
const plain = (text: string) => decode(text).split(/\r?\n/).map(escapeMarkdown).join("\n");
const ordered = (items: LegacyRecord[]) =>
  [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
// Noot 1.x listed unfinished tasks first, then finished ones, each in their own order.
const taskOrder = (items: LegacyRecord[]) =>
  ordered(items).sort((a, b) => Number(!!a.completed) - Number(!!b.completed));
const clip = (text: string, max: number) =>
  [...text].length > max ? [...text].slice(0, max - 1).join("") + "…" : text;

/** Turns a drawing's strokes into an SVG image in Markdown. */
function drawing(strokes: unknown): string {
  const list: unknown = typeof strokes === "string" ? JSON.parse(strokes || "[]") : (strokes ?? []);
  if (!Array.isArray(list)) throw new Error(t("The drawing has an unknown format."));
  if (!list.length) return "";
  const items = list as Stroke[];
  let maxX = 600,
    maxY = 400,
    minX = 0,
    minY = 0;
  const safeColor = (c = "") =>
    /^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i.test(c) ? c : "#222222";
  // Noot 1.x drew on a dark canvas, so light strokes get a dark background.
  const light = (c: string) => {
    const h = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(c)?.[1];
    if (!h) return /^white$/i.test(c);
    const v =
      h.length === 3
        ? [...h].map((x) => parseInt(x + x, 16))
        : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [r = 0, g = 0, b = 0] = v;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.75;
  };
  const pens = items.filter((s) => s.drawMode !== false).map((s) => safeColor(s.strokeColor));
  const background = pens.length && pens.every(light) ? "#1e1f24" : "#ffffff";
  const paths = items
    .map((stroke) => {
      const points = (stroke.paths ?? []).filter(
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
  return `![${t("Imported drawing")}](data:image/svg+xml;base64,${btoa(svg)})`;
}

/**
 * Converts Noot 1.x's files to a backup. Each list becomes a note with a checklist, drawings
 * become images, and folders keep their structure. The ids are stable, so importing again can
 * skip what is already there.
 */
export function convertLegacy(files: LegacyFiles): Snapshot {
  if (files["categories.db"] == null || files["tasks.db"] == null)
    throw new Error(
      t(
        "Choose categories.db and tasks.db, and folders.db and paintings.db if they are in Noot_save.",
      ),
    );
  const originalFolders = ordered(readNeDB(files["folders.db"]));
  const categories = ordered(readNeDB(files["categories.db"]));
  const tasks = ordered(readNeDB(files["tasks.db"]));
  const paintings = readNeDB(files["paintings.db"]);
  const folderIds = new Set(originalFolders.map((f) => f._id));
  // Noot 1.x could leave a parentId behind after the parent was deleted. It showed those
  // folders at the top level, and so does this.
  const folders = originalFolders.map((f): Folder => ({
    id: `legacy-folder-${f._id}`,
    name: clip((f.name ?? "").trim() || t("Untitled folder"), 80),
    parent_id: f.parentId && folderIds.has(f.parentId) ? `legacy-folder-${f.parentId}` : null,
  }));
  const categoryIds = new Set(categories.map((c) => c._id));
  const orphans = tasks.filter((task) => !task.categoryId || !categoryIds.has(task.categoryId));
  if (orphans.length) categories.push({ _id: "unfiled-recovered", name: t("Recovered notes") });
  const notes = categories.map((category): Note => {
    const entries = taskOrder(
      category._id === "unfiled-recovered"
        ? orphans
        : tasks.filter((task) => task.categoryId === category._id),
    );
    const body = entries
      .map((task) => {
        // Noot 1.x showed the text as HTML. Without tags, entities are decoded and Markdown
        // characters escaped, so the text looks the way it used to.
        const source = task.text ?? "";
        const text = /<\/?[a-z][^>]*>/i.test(source)
          ? markdown.turndown(source.replace(/\r?\n/g, "<br>"))
          : plain(source);
        return `- [${task.completed ? "x" : " "}] ${text.replace(/\n/g, "\n  ")}`;
      })
      .join("\n\n");
    return {
      id: `legacy-note-${category._id}`,
      title: clip(category.name || t("Untitled note"), 300),
      body,
      folder_id:
        category.folderId && folderIds.has(category.folderId)
          ? `legacy-folder-${category.folderId}`
          : null,
      favorite: false,
      trashed: false,
      created_at: timestamp(category.createdAt),
      updated_at: timestamp(category.updatedAt),
    };
  });
  for (const painting of paintings)
    notes.push({
      id: `legacy-drawing-${painting._id}`,
      title: clip(painting.name || t("Drawing"), 300),
      body: drawing(painting.strokes),
      folder_id: null,
      favorite: false,
      trashed: false,
      created_at: timestamp(painting.createdAt),
      updated_at: timestamp(painting.updatedAt),
    });
  return { version: 2, folders, notes };
}

/** Leaves out the folders and notes that an earlier import already added. */
export function onlyNewLegacy(imported: Backup, existing: Snapshot): Backup {
  return {
    ...imported,
    folders: imported.folders.filter((f) => !existing.folders.some((x) => x.id === f.id)),
    notes: imported.notes.filter((n) => !existing.notes.some((x) => x.id === n.id)),
  };
}

/**
 * Converts the files, checks everything like a backup and keeps the stable ids, so importing
 * again only adds what is missing. Edited notes are never overwritten.
 */
export function prepareLegacyImport(files: LegacyFiles, existing: Snapshot): Backup {
  const lower = Object.fromEntries(
    Object.entries(files).map(([name, text]) => [name.toLowerCase(), text]),
  );
  return onlyNewLegacy(prepareBackup(convertLegacy(lower), keepIds), existing);
}
