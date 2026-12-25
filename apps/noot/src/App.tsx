import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  ChangeEvent,
  CSSProperties,
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  UIEvent,
} from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpDown,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  FilePlus,
  FileText,
  FolderInput,
  Folder,
  FolderOpen,
  FolderPlus,
  LoaderCircle,
  Menu,
  MoreHorizontal,
  Pencil,
  PanelLeftClose,
  Plus,
  Search,
  Settings2,
  Star,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { folderFamily, folderPath, folderTree, withoutFolder } from "./folders";
import { version } from "../package.json";
import { readPlace, resolvePlace, writePlace } from "./place";
import { newId, plainText, prepareBackup } from "./data";
import * as ipc from "./lib/ipc";
import { Menu as PopupMenu, textFieldItems, CopyIcon } from "./Menu";
import type { MenuItem, MenuProps } from "./Menu";
import RichEditor from "./RichEditor";
import type { EditorHandle } from "./RichEditor";
import { Tooltip } from "./Tooltip";
import { IconButton } from "./IconButton";
import { Toast } from "./Toast";
import type { ToastMessage } from "./Toast";
import { countCharacters, countMatches, countNotes, countWords } from "./i18n/counts";
import { prepareLegacyImport, type LegacyFiles } from "./legacy";
import { ConfirmDialog } from "./dialogs/ConfirmDialog";
import type { ConfirmAction } from "./dialogs/ConfirmDialog";
import { FolderDialog } from "./dialogs/FolderDialog";
import { LinkDialog } from "./dialogs/LinkDialog";
import { SettingsDialog } from "./dialogs/SettingsDialog";
import { ShortcutsDialog } from "./dialogs/ShortcutsDialog";
import { safeHref } from "./richtext";
import { useUpdate } from "@fizz/hooks/update";
import type {
  BuiltInView,
  // Folder is also an icon from lucide-react.
  Folder as FolderData,
  Note,
  Notify,
  Place,
  Snapshot,
  SortOrder,
  Theme,
  View,
} from "./types";
import { errorText, locale, t, useLang } from "./i18n";

const DEV = import.meta.env?.DEV;

// A function, so the names are translated in the current language.
const labels = (): Record<string, string> => ({
  all: t("All notes"),
  favorites: t("Favorites"),
  recent: t("Recent"),
  trash: t("Trash"),
  unfiled: t("No folder"),
});
const dateLabel = (value: number) =>
  new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short" }).format(value);
const wordsIn = (body: string) => plainText(body).split(/\s+/).filter(Boolean).length;

/** The element an event happened in that matches selector, if the target is an element. */
const closestTo = (target: EventTarget | null, selector: string) =>
  target instanceof Element ? target.closest(selector) : null;
/** Whether a note's folder is in a set of folder ids. Notes without a folder are in none. */
const inFolders = (family: Set<string>, folderId: string | null) =>
  folderId !== null && family.has(folderId);

/** The dialog that is open, and what it is about. */
type Dialog =
  | { type: "folder"; folder?: FolderData; parent?: string; moveNote?: string }
  | ConfirmAction
  | { type: "link"; current: string; apply: (input: string) => void }
  | { type: "settings" }
  | { type: "shortcuts" };

/** A menu that is open: everything Menu takes except onClose, which App adds. */
type OpenMenu = Omit<MenuProps, "onClose">;

/** What is being dragged. */
type DragItem = { folder: FolderData; note?: undefined } | { note: Note; folder?: undefined };

type SaveState = "saved" | "pending" | "saving" | "error";

export default function App() {
  // Re-renders everything when the language changes, since t() reads it while rendering.
  const lang = useLang();
  const [data, setData] = useState<Snapshot | null>(null);
  const dataRef = useRef<Snapshot | null>(null);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<View>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortOrder>("updated");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [mobileEditor, setMobileEditor] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [narrowNav, setNarrowNav] = useState(() => matchMedia("(max-width: 980px)").matches);
  const sidebarRef = useRef<HTMLElement>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem("noot.collapsed") ?? "null");
      return new Set(Array.isArray(stored) ? stored.map(String) : []);
    } catch {
      return new Set<string>();
    }
  });
  // What is being dragged ({ folder } or { note }) and the folder it is held over.
  const dragging = useRef<DragItem | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // Only "light" and "dark" are ever stored, by the settings dialog.
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("noot.theme") as Theme | null) || "light",
  );
  const [fontSize, setFontSize] = useState(() =>
    Math.min(20, Math.max(14, Number(localStorage.getItem("noot.fontSize")) || 16)),
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const editorHandle = useRef<EditorHandle>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const legacyRef = useRef<HTMLInputElement>(null);
  const pending = useRef(new Map<string, Note>());
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const actionsRef = useRef<{
    createNote: () => void;
    openSearch: () => void;
    flush: () => Promise<void>;
  } | null>(null);
  // Set by load before anything reads it.
  const place = useRef<Place>({ view: "all", note: null, editor: false, scroll: 0 });
  const scrollRef = useRef<HTMLDivElement>(null);
  // Every action below runs after the data is loaded, so it is never null there.
  const snapshot = () => dataRef.current as Snapshot;

  const replaceData = useCallback((next: Snapshot) => {
    dataRef.current = next;
    setData(next);
  }, []);
  // notify("Klart.") or notify("Det gick fel.", "error")
  const notify = useCallback<Notify>(
    (message, kind = "success") => setToast({ message, kind, id: Date.now() }),
    [],
  );
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), toast.kind === "error" ? 7000 : 4500);
    return () => clearTimeout(timeout);
  }, [toast]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("noot.theme", theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem("noot.fontSize", String(fontSize));
  }, [fontSize]);
  const [checkUpdates, setCheckUpdates] = useState(
    () => localStorage.getItem("noot.checkUpdates") !== "false",
  );
  useEffect(() => {
    localStorage.setItem("noot.checkUpdates", String(checkUpdates));
  }, [checkUpdates]);
  const update = useUpdate(checkUpdates);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    const media = matchMedia("(max-width: 980px)");
    const change = () => {
      setNarrowNav(media.matches);
      if (!media.matches) setSidebarOpen(false);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!sidebarOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const buttons = () =>
      // Links have no disabled property, so they always count.
      Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>("button,a[href]") ?? []).filter(
        (el) => !(el as HTMLButtonElement).disabled,
      );
    buttons()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setSidebarOpen(false);
      }
      if (e.key === "Tab") {
        const elements = buttons(),
          first = elements[0],
          last = elements.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [sidebarOpen]);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const result = await ipc.getSnapshot();
      place.current = resolvePlace(readPlace(), result, Object.keys(labels()));
      replaceData(result);
      setView(place.current.view);
      setSelectedId(place.current.note);
      setMobileEditor(place.current.editor);
    } catch (error) {
      setLoadError(errorText(error));
    }
  }, [replaceData]);
  useEffect(() => {
    load();
  }, [load]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (saving.current) return saving.current;
    if (!pending.current.size) return;
    setSaveState("saving");
    saving.current = (async () => {
      try {
        while (pending.current.size) {
          // The loop only runs while the map has entries.
          const [id, note] = pending.current.entries().next().value as [string, Note];
          await ipc.saveNote(note);
          if (pending.current.get(id) === note) pending.current.delete(id);
        }
        setSaveState("saved");
        setSaveError("");
      } catch (error) {
        setSaveState("error");
        setSaveError(errorText(error));
        throw error;
      } finally {
        saving.current = null;
      }
    })();
    return saving.current;
  }, []);

  useEffect(() => {
    localStorage.setItem("noot.collapsed", JSON.stringify([...collapsed]));
  }, [collapsed]);
  const setFolderOpen = (id: string, open: boolean) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (open) next.delete(id);
      else next.add(id);
      return next;
    });

  // Files dropped outside the editor would otherwise open in place of the app.
  useEffect(() => {
    const guard = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes("Files")) return;
      if (closestTo(e.target, '[contenteditable="true"]')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
    };
  }, []);

  const queueNote = useCallback(
    (note: Note) => {
      pending.current.set(note.id, note);
      setSaveState("pending");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        flush().catch(() => {});
      }, 400);
    },
    [flush],
  );

  const updateNote = useCallback(
    (id: string, changes: Partial<Note>) => {
      const current = dataRef.current;
      const old = current?.notes.find((n) => n.id === id);
      if (!current || !old) return;
      const note = { ...old, ...changes, updated_at: Date.now() };
      replaceData({
        ...current,
        notes: current.notes.map((n) => (n.id === id ? note : n)),
      });
      queueNote(note);
    },
    [replaceData, queueNote],
  );

  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.size) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const onBlur = () => {
      flush().catch(() => {});
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("blur", onBlur);
    let dispose: (() => void) | undefined,
      cancelled = false;
    if (ipc.native)
      import("@tauri-apps/api/window")
        .then(async ({ getCurrentWindow }) => {
          const currentWindow = getCurrentWindow();
          const unlisten = await currentWindow.onCloseRequested(async (event) => {
            event.preventDefault();
            try {
              await flush();
              await currentWindow.destroy();
            } catch {
              notify(t("Noot stays open because your changes could not be saved."), "error");
            }
          });
          if (cancelled) unlisten();
          else dispose = unlisten;
        })
        .catch((error) => notify(errorText(error), "error"));
    return () => {
      cancelled = true;
      dispose?.();
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("blur", onBlur);
    };
  }, [flush, notify]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      notify(t("Could not finish: {error}", { error: errorText(error) }), "error");
    } finally {
      setBusy(false);
    }
  };

  const createNote = useCallback(
    // Buttons call it with their click event, which counts as no target.
    (target?: View | ReactMouseEvent) => {
      const current = dataRef.current;
      if (!current) return;
      const now = Date.now();
      const place = typeof target === "string" ? target : view;
      const folderId = current.folders.some((f) => f.id === place) ? place : null;
      const note: Note = {
        id: newId(),
        title: "",
        body: "",
        folder_id: folderId,
        favorite: place === "favorites",
        trashed: false,
        created_at: now,
        updated_at: now,
      };
      replaceData({
        ...current,
        notes: [note, ...current.notes],
      });
      queueNote(note);
      setSelectedId(note.id);
      setQuery("");
      setMobileEditor(true);
      setSidebarOpen(false);
      if (typeof target === "string" && target !== view) setView(target);
      else if (view === "trash") setView("all");
      requestAnimationFrame(() => titleRef.current?.focus());
    },
    [view, replaceData, queueNote],
  );

  const openSearch = () => {
    setFocusMode(false);
    setMobileEditor(false);
    setSidebarOpen(false);
    requestAnimationFrame(() => searchRef.current?.focus());
  };
  actionsRef.current = { createNote, openSearch, flush };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const actions = actionsRef.current;
      if (!actions) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        actions.createNote();
      }
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        actions.openSearch();
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        actions.flush().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const folders = data?.folders || [];
  const notes = data?.notes || [];
  const currentFolder = folders.find((f) => f.id === view);
  const viewTitle = currentFolder?.name || labels()[view] || t("Notes");
  // Search and sorting follow the language, so the lists are rebuilt when it changes.
  const tag = locale();
  const searchIndex = useMemo(
    () =>
      new Map(notes.map((n) => [n.id, `${n.title}\n${plainText(n.body)}`.toLocaleLowerCase(tag)])),
    [notes, tag],
  );
  // A folder also shows the notes in its subfolders.
  const viewFolders = useMemo(() => folderFamily(folders, view), [folders, view]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase(tag);
    const collator = new Intl.Collator(tag);
    return notes
      .filter((n) => {
        if (view === "trash" ? !n.trashed : n.trashed) return false;
        if (view === "favorites" && !n.favorite) return false;
        if (view === "unfiled" && n.folder_id) return false;
        if (!labels()[view] && !inFolders(viewFolders, n.folder_id)) return false;
        return !term || !!searchIndex.get(n.id)?.includes(term);
      })
      .sort((a, b) =>
        sort === "title"
          ? collator.compare(a.title || t("Untitled note"), b.title || t("Untitled note"))
          : sort === "created"
            ? b.created_at - a.created_at
            : b.updated_at - a.updated_at,
      );
  }, [notes, view, viewFolders, query, sort, searchIndex, tag]);
  const selected = filtered.find((n) => n.id === selectedId) || filtered[0] || null;
  const noteFolderPath = selected ? folderPath(folders, selected.folder_id) : [];
  const noteFolder = noteFolderPath.at(-1);
  const liveNotes = notes.filter((n) => !n.trashed);
  const chooseView = (id: View) => {
    setView(id);
    setQuery("");
    setMobileEditor(false);
    setSidebarOpen(false);
    setFocusMode(false);
    if (id === "recent") setSort("updated");
  };
  const chooseNote = (note: Note) => {
    setSelectedId(note.id);
    setMobileEditor(true);
  };

  const saveFolder = async (name: string) => {
    if (dialog?.type !== "folder" || !name.trim() || busy) return;
    await run(async () => {
      const folder: FolderData = {
        id: dialog.folder?.id || newId(),
        name: name.trim(),
        parent_id: (dialog.folder ? dialog.folder.parent_id : dialog.parent) ?? null,
      };
      await ipc.saveFolder(folder);
      const current = snapshot();
      replaceData({
        ...current,
        folders: current.folders.some((f) => f.id === folder.id)
          ? current.folders.map((f) => (f.id === folder.id ? folder : f))
          : [...current.folders, folder],
      });
      if (folder.parent_id) setFolderOpen(folder.parent_id, true);
      setDialog(null);
      if (dialog.moveNote) updateNote(dialog.moveNote, { folder_id: folder.id });
      else chooseView(folder.id);
      notify(dialog.folder ? t("The folder has been renamed.") : t("The folder has been created."));
    });
  };

  const moveFolder = (id: string, parentId: string | null) => {
    const current = snapshot();
    const old = current.folders.find((f) => f.id === id);
    if (!old || (old.parent_id ?? null) === parentId) return;
    if (parentId && folderFamily(current.folders, id).has(parentId)) return;
    run(async () => {
      const folder = { ...old, parent_id: parentId };
      await ipc.saveFolder(folder);
      replaceData({
        ...snapshot(),
        folders: snapshot().folders.map((f) => (f.id === id ? folder : f)),
      });
      if (parentId) setFolderOpen(parentId, true);
      const target = snapshot().folders.find((f) => f.id === parentId);
      notify(
        target ? t("Moved to “{name}”.", { name: target.name }) : t("Moved to the top level."),
      );
    });
  };

  // Drag and drop: folders and notes can be dropped on a folder, folders also on the
  // heading (top level) and notes on t("No folder"). The target is null for both of those.
  const dragSource = (item: DragItem) => ({
    draggable: true,
    onDragStart: (e: ReactDragEvent) => {
      dragging.current = item;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("application/x-noot", "");
    },
    onDragEnd: () => {
      dragging.current = null;
      setDropTarget(null);
    },
  });
  const dropZone = (key: string, targetId: string | null, accepts: "folder" | "note" | "any") => {
    const allowed = () => {
      const item = dragging.current;
      if (accepts !== "any" && !item?.[accepts]) return false;
      return !item?.folder || !targetId || !folderFamily(folders, item.folder.id).has(targetId);
    };
    return {
      onDragOver: (e: ReactDragEvent) => {
        if (!dragging.current || !allowed()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDropTarget(key);
      },
      onDragLeave: (e: ReactDragEvent) => {
        // The element left for is a node, or null when leaving the window.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDropTarget((current) => (current === key ? null : current));
      },
      onDrop: (e: ReactDragEvent) => {
        const item = dragging.current;
        if (!item || !allowed()) return;
        e.preventDefault();
        setDropTarget(null);
        if (item.folder !== undefined) moveFolder(item.folder.id, targetId);
        else if (item.note.folder_id !== targetId)
          updateNote(item.note.id, { folder_id: targetId });
      },
    };
  };

  const exportBackup = () =>
    run(async () => {
      await flush();
      if (ipc.native) {
        const path = await ipc.exportBackup();
        if (path) notify(t("The backup has been saved."));
      } else
        download(
          JSON.stringify(snapshot(), null, 2),
          `noot-${new Date().toISOString().slice(0, 10)}.json`,
          "application/json",
        );
    });
  const download = (text: string, name: string, mime: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const importFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    run(async () => {
      if (file.size > 20_000_000) throw new Error(t("The file can be at most 20 MB."));
      const imported = prepareBackup(JSON.parse(await file.text()));
      setDialog({ type: "import", imported, fileName: file.name });
    });
  };
  const startLegacyImport = (files: LegacyFiles, source: string) => {
    const imported = prepareLegacyImport(files, snapshot());
    if (!imported.notes.length && !imported.folders.length) {
      notify(t("Everything from the old Noot has already been imported."), "info");
      return;
    }
    setDialog({ type: "import", imported, fileName: source, legacy: true });
  };
  // Reads Noot 1.x's folder directly, or lets you choose the files when it is not found.
  const importLegacy = () =>
    run(async () => {
      await flush();
      if (ipc.native) {
        const files = await ipc.readLegacyNoot();
        if (files) return startLegacyImport(files, t("the old Noot"));
        notify(
          t("Could not find the old Noot. Choose the files in %APPDATA%\\Noot\\Noot_save."),
          "info",
        );
      }
      legacyRef.current?.click();
    });
  const importLegacyFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const list = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!list.length) return;
    run(async () => {
      const files: LegacyFiles = {};
      for (const file of list) {
        if (file.size > 50_000_000)
          throw new Error(t("{file} is larger than 50 MB.", { file: file.name }));
        files[file.name.toLowerCase()] = await file.text();
      }
      startLegacyImport(files, t("{n} selected files", { n: list.length }));
    });
  };
  const confirmAction = () =>
    run(async () => {
      await flush();
      if (dialog?.type === "deleteFolder") {
        await ipc.deleteFolder(dialog.folder.id);
        const path = folderPath(snapshot().folders, dialog.folder.id);
        replaceData(withoutFolder(snapshot(), dialog.folder.id));
        if (view === dialog.folder.id) chooseView(path.at(-2)?.id || "all");
        notify(t("The folder was removed. Its notes are still there."));
      } else if (dialog?.type === "deleteNote") {
        await ipc.deleteNote(dialog.note.id);
        replaceData({
          ...snapshot(),
          notes: snapshot().notes.filter((n) => n.id !== dialog.note.id),
        });
        notify(t("The note has been deleted for good."));
      } else if (dialog?.type === "import") {
        await ipc.importBackup(dialog.imported);
        const result = await ipc.getSnapshot();
        replaceData(result);
        chooseView("all");
        setSelectedId(dialog.imported.notes[0]?.id || null);
        notify(t("{notes} imported.", { notes: countNotes(dialog.imported.notes.length) }));
      }
      setDialog(null);
    });

  const openMenu = useCallback((config: OpenMenu) => setMenu(config), []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openFrom = (e: ReactMouseEvent, config: { items: MenuItem[]; label?: string }) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu({ x: e.clientX, y: e.clientY, ...config });
  };
  // Clicking the same button again closes the menu.
  const openBelow = (
    e: ReactMouseEvent<HTMLElement>,
    config: { items: MenuItem[]; label?: string; align?: "start" | "end" },
  ) =>
    menu?.label === config.label
      ? closeMenu()
      : openMenu({ anchor: e.currentTarget.getBoundingClientRect(), ...config });
  const openLink = useCallback(
    (href: string) => {
      if (!safeHref(href)) return;
      if (ipc.native) ipc.openLink(href).catch((error) => notify(errorText(error), "error"));
      else window.open(href, "_blank", "noopener,noreferrer");
    },
    [notify],
  );
  const requestLink = useCallback((current: string, apply: (input: string) => void) => {
    setDialog({ type: "link", current, apply });
  }, []);

  const duplicateNote = (note: Note) => {
    const copy: Note = {
      ...note,
      id: newId(),
      title: t("{title} (copy)", { title: note.title || t("Untitled note") }),
      trashed: false,
      created_at: Date.now(),
      updated_at: Date.now(),
    };
    replaceData({ ...snapshot(), notes: [copy, ...snapshot().notes] });
    queueNote(copy);
    setSelectedId(copy.id);
    if (view === "trash") setView("all");
  };
  const exportNote = (note: Note) =>
    run(async () => {
      await flush();
      if (ipc.native) {
        const path = await ipc.exportNote(note.id);
        if (path) notify(t("The note has been exported."));
      } else
        download(
          `# ${note.title}\n\n${note.body}`,
          `${(note.title || t("note")).replace(/[<>:"/\\|?*]/g, "-")}.md`,
          "text/markdown",
        );
    });
  const trashNote = (note: Note) => {
    updateNote(note.id, { trashed: true });
    notify(t("Moved to the trash. You can restore it from there."));
  };
  const restoreNote = (note: Note) => {
    updateNote(note.id, { trashed: false });
    notify(t("The note has been restored."));
  };
  const folderChoices = (note: Note): MenuItem[] => [
    {
      label: t("No folder"),
      checked: !note.folder_id,
      onSelect: () => updateNote(note.id, { folder_id: null }),
    },
    ...folderTree(dataRef.current?.folders || []).map(({ folder: f, depth }) => ({
      label: f.name,
      depth,
      checked: note.folder_id === f.id,
      onSelect: () => updateNote(note.id, { folder_id: f.id }),
    })),
    { type: "separator" },
    {
      label: t("New folder…"),
      icon: Plus,
      onSelect: () => setDialog({ type: "folder", moveNote: note.id }),
    },
  ];
  const noteItems = (note: Note): MenuItem[] =>
    note.trashed
      ? [
          { label: t("Open"), icon: FileText, onSelect: () => chooseNote(note) },
          { type: "separator" },
          { label: t("Restore"), icon: Undo2, onSelect: () => restoreNote(note) },
          { label: t("Export Markdown"), icon: ArrowDownToLine, onSelect: () => exportNote(note) },
          { type: "separator" },
          {
            label: t("Delete for good…"),
            icon: Trash2,
            danger: true,
            onSelect: () => setDialog({ type: "deleteNote", note }),
          },
        ]
      : [
          { label: t("Open"), icon: FileText, onSelect: () => chooseNote(note) },
          {
            label: note.favorite ? t("Remove from favorites") : t("Add to favorites"),
            icon: Star,
            onSelect: () => updateNote(note.id, { favorite: !note.favorite }),
          },
          { label: t("Move to"), icon: FolderInput, items: folderChoices(note) },
          { type: "separator" },
          { label: t("Duplicate"), icon: Copy, onSelect: () => duplicateNote(note) },
          { label: t("Export Markdown"), icon: ArrowDownToLine, onSelect: () => exportNote(note) },
          {
            label: t("Copy as text"),
            icon: CopyIcon,
            onSelect: () =>
              navigator.clipboard
                .writeText(`${note.title}\n\n${plainText(note.body)}`.trim())
                .then(() => notify(t("Copied.")))
                .catch(() => notify(t("Could not copy."), "error")),
          },
          { type: "separator" },
          {
            label: t("Move to trash"),
            icon: Trash2,
            danger: true,
            onSelect: () => trashNote(note),
          },
        ];
  // Where a folder can go: anywhere except into itself or its own subfolders.
  const parentChoices = (folder: FolderData): MenuItem[] => {
    const all = dataRef.current?.folders || [];
    const family = folderFamily(all, folder.id);
    const parentId = folderPath(all, folder.id).at(-2)?.id ?? null;
    return [
      {
        label: t("Top level"),
        checked: parentId === null,
        onSelect: () => moveFolder(folder.id, null),
      },
      ...folderTree(all)
        .filter(({ folder: f }) => !family.has(f.id))
        .map(({ folder: f, depth }) => ({
          label: f.name,
          depth,
          checked: f.id === parentId,
          onSelect: () => moveFolder(folder.id, f.id),
        })),
    ];
  };
  const folderItems = (folder: FolderData): MenuItem[] => [
    { label: t("New note here"), icon: FilePlus, onSelect: () => createNote(folder.id) },
    {
      label: t("New subfolder…"),
      icon: FolderPlus,
      onSelect: () => setDialog({ type: "folder", parent: folder.id }),
    },
    { label: t("Move to"), icon: FolderInput, items: parentChoices(folder) },
    { type: "separator" },
    {
      label: t("Rename…"),
      icon: Pencil,
      onSelect: () => setDialog({ type: "folder", folder }),
    },
    {
      label: t("Remove folder…"),
      icon: Trash2,
      danger: true,
      onSelect: () => setDialog({ type: "deleteFolder", folder }),
    },
  ];
  const viewItems = (id: View): MenuItem[] => [
    { label: t("Open"), icon: FileText, onSelect: () => chooseView(id) },
    { label: t("New note"), icon: FilePlus, onSelect: () => createNote(id) },
  ];

  // Right-click everywhere: custom menus where they exist, otherwise cut/copy/paste
  // in text fields. The webview's own menu is only available during development.
  useEffect(() => {
    const onContext = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      // The selector only matches text fields.
      const field = closestTo(
        e.target,
        'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="url"]',
      ) as HTMLInputElement | HTMLTextAreaElement | null;
      if (field) {
        e.preventDefault();
        setMenu({
          x: e.clientX,
          y: e.clientY,
          items: textFieldItems(field, notify),
          label: t("Text"),
        });
        return;
      }
      const text = getSelection()?.toString();
      if (text) {
        e.preventDefault();
        setMenu({
          x: e.clientX,
          y: e.clientY,
          label: t("Selection"),
          items: [
            {
              label: t("Copy"),
              icon: CopyIcon,
              shortcut: "Ctrl C",
              onSelect: () =>
                navigator.clipboard.writeText(text).catch(() => document.execCommand("copy")),
            },
          ],
        });
        return;
      }
      if (!DEV || !e.shiftKey) e.preventDefault();
    };
    document.addEventListener("contextmenu", onContext);
    return () => document.removeEventListener("contextmenu", onContext);
  }, [notify]);

  useLayoutEffect(() => {
    const resizeTitle = () => {
      const input = titleRef.current;
      if (!input) return;
      input.style.height = "auto";
      input.style.height = `${input.scrollHeight + 1}px`;
    };
    resizeTitle();
    window.addEventListener("resize", resizeTitle);
    return () => window.removeEventListener("resize", resizeTitle);
  }, [selected?.id, selected?.title, mobileEditor, focusMode]);

  // Saved as you go rather than on close, so it also survives a crash or a restart.
  const shownId = selected?.id;
  const loaded = Boolean(data);
  useEffect(() => {
    if (!loaded) return;
    const { note, scroll } = place.current;
    place.current = {
      view,
      note: shownId ?? note,
      editor: mobileEditor,
      scroll: !shownId || shownId === note ? scroll : 0,
    };
    writePlace(place.current);
  }, [loaded, view, shownId, mobileEditor]);
  const rememberScroll = (e: UIEvent<HTMLDivElement>) => {
    place.current.scroll = Math.round(e.currentTarget.scrollTop);
    writePlace(place.current);
  };
  // Scrolls back once at startup. Images make the note taller as they load, so keep
  // trying for a moment unless the user starts scrolling or typing.
  useEffect(() => {
    if (!loaded) return;
    document.querySelector(".note-preview.selected")?.scrollIntoView({ block: "nearest" });
    const box = scrollRef.current;
    const content = box?.firstElementChild;
    const target = place.current.scroll;
    if (!box || !content || !target) return;
    const events = ["wheel", "pointerdown", "keydown"];
    const stop = () => {
      observer.disconnect();
      clearTimeout(timeout);
      events.forEach((name) => window.removeEventListener(name, stop));
    };
    const observer = new ResizeObserver(() => {
      box.scrollTop = target;
      if (Math.abs(box.scrollTop - target) < 2) stop();
    });
    const timeout = setTimeout(stop, 3000);
    events.forEach((name) => window.addEventListener(name, stop));
    observer.observe(content);
    return stop;
  }, [loaded]);

  if (!data)
    return (
      <main className="boot-state">
        <img src="/noot.svg" width="48" height="48" alt="" />
        <h1>{loadError ? t("Could not open your notes") : t("Opening Noot")}</h1>
        {loadError ? (
          <>
            <p>{loadError}</p>
            <button className="primary-button" onClick={load}>
              {t("Try again")}
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </main>
    );

  return (
    <div
      className={`app ${focusMode ? "focus-mode" : ""} ${mobileEditor ? "show-editor" : ""}`}
      // React's style type has no CSS variables, so they are passed as CSSProperties.
      style={{ "--editor-font-size": `${fontSize}px` } as CSSProperties}
    >
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label={t("Close navigation")}
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        ref={sidebarRef}
        inert={narrowNav && !sidebarOpen}
        className={`sidebar ${sidebarOpen ? "is-open" : ""}`}
        aria-label={t("Main navigation")}
      >
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            chooseView("all");
          }}
          aria-label={t("Noot, all notes")}
        >
          <img src="/noot.svg" alt="" />
          <span>noot</span>
          <span className="version-label">{version.replace(/\.0$/, "")}</span>
        </a>
        <button className="new-note" onClick={createNote}>
          <Plus size={18} />
          <span>{t("New note")}</span>
          <kbd>Ctrl N</kbd>
        </button>
        <nav className="main-nav" aria-label={t("Note views")}>
          {(
            [
              [FileText, "all", liveNotes.length],
              [Star, "favorites", liveNotes.filter((n) => n.favorite).length],
              [Clock3, "recent", null],
            ] satisfies [LucideIcon, BuiltInView, number | null][]
          ).map(([Icon, id, count]) => (
            <button
              key={id}
              className={`nav-item ${view === id ? "active" : ""}`}
              aria-current={view === id ? "page" : undefined}
              onClick={() => chooseView(id)}
              onContextMenu={(e) => openFrom(e, { items: viewItems(id), label: labels()[id] })}
            >
              <Icon size={18} strokeWidth={1.6} />
              <span>{labels()[id]}</span>
              {count != null && <span className="nav-count">{count}</span>}
            </button>
          ))}
        </nav>
        <section className="folders-section">
          <div
            className={`section-label ${dropTarget === "top" ? "drop-target" : ""}`}
            {...dropZone("top", null, "folder")}
          >
            <span>{t("MY FOLDERS")}</span>
            <IconButton
              icon={Plus}
              label={t("Create folder")}
              onClick={() => setDialog({ type: "folder" })}
            />
          </div>
          <nav aria-label={t("Folders")}>
            {folderTree(folders, collapsed).map(({ folder, depth, hasChildren }) => {
              const open = !collapsed.has(folder.id);
              const family = folderFamily(folders, folder.id);
              return (
                <div
                  key={folder.id}
                  className="folder-row"
                  style={{ "--depth": Math.min(depth, 6) } as CSSProperties}
                >
                  {hasChildren && (
                    <button
                      type="button"
                      className="folder-toggle"
                      aria-expanded={open}
                      aria-label={
                        open
                          ? t("Collapse {name}", { name: folder.name })
                          : t("Expand {name}", { name: folder.name })
                      }
                      onClick={() => setFolderOpen(folder.id, !open)}
                    >
                      <ChevronRight size={12} />
                    </button>
                  )}
                  <button
                    className={`nav-item folder-nav ${view === folder.id ? "active" : ""} ${dropTarget === folder.id ? "drop-target" : ""}`}
                    data-tip={folder.name}
                    data-tip-clipped=""
                    aria-current={view === folder.id ? "page" : undefined}
                    onClick={() => chooseView(folder.id)}
                    onKeyDown={(e) => {
                      if (!hasChildren || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
                      e.preventDefault();
                      setFolderOpen(folder.id, e.key === "ArrowRight");
                    }}
                    onContextMenu={(e) =>
                      openFrom(e, { items: folderItems(folder), label: folder.name })
                    }
                    {...dragSource({ folder })}
                    {...dropZone(folder.id, folder.id, "any")}
                  >
                    {hasChildren && open ? (
                      <FolderOpen size={17} strokeWidth={1.6} className="folder-icon" />
                    ) : (
                      <Folder size={17} strokeWidth={1.6} className="folder-icon" />
                    )}
                    <span>{folder.name}</span>
                    <span className="folder-count">
                      {liveNotes.filter((n) => inFolders(family, n.folder_id)).length}
                    </span>
                  </button>
                </div>
              );
            })}
            <button
              className={`nav-item ${view === "unfiled" ? "active" : ""} ${dropTarget === "unfiled" ? "drop-target" : ""}`}
              {...dropZone("unfiled", null, "note")}
              onClick={() => chooseView("unfiled")}
              onContextMenu={(e) =>
                openFrom(e, { items: viewItems("unfiled"), label: t("No folder") })
              }
            >
              <FileText size={17} strokeWidth={1.6} />
              <span>{t("No folder")}</span>
              <span className="folder-count">{liveNotes.filter((n) => !n.folder_id).length}</span>
            </button>
          </nav>
        </section>
        <div className="sidebar-bottom">
          <button
            className={`nav-item ${view === "trash" ? "active" : ""}`}
            onClick={() => chooseView("trash")}
            onContextMenu={(e) =>
              openFrom(e, {
                label: t("Trash"),
                items: [{ label: t("Open"), icon: Trash2, onSelect: () => chooseView("trash") }],
              })
            }
          >
            <Trash2 size={17} strokeWidth={1.6} />
            <span>{t("Trash")}</span>
            {notes.some((n) => n.trashed) && (
              <span className="folder-count">{notes.filter((n) => n.trashed).length}</span>
            )}
          </button>
          <button className="nav-item" onClick={() => setDialog({ type: "settings" })}>
            <Settings2 size={17} strokeWidth={1.6} />
            <span>{t("Settings")}</span>
          </button>
        </div>
      </aside>

      <section className="note-panel" aria-label={t("Note list")}>
        <header className="list-header">
          <div className="list-heading">
            <IconButton
              icon={Menu}
              label={t("Open navigation")}
              onClick={() => setSidebarOpen(true)}
            />
            <h1 data-tip={viewTitle} data-tip-clipped="">
              {viewTitle}
            </h1>
            <span className="heading-count">{filtered.length}</span>
            {currentFolder && (
              <IconButton
                icon={MoreHorizontal}
                label={t("Manage folder")}
                aria-haspopup="menu"
                aria-expanded={menu?.label === currentFolder.name}
                onClick={(e) =>
                  openBelow(e, { items: folderItems(currentFolder), label: currentFolder.name })
                }
              />
            )}
          </div>
          <div className="search-box">
            <Search size={16} />
            <input
              ref={searchRef}
              aria-label={t("Search notes")}
              placeholder={t("Search this view…")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setMobileEditor(false);
              }}
            />
            {query ? (
              <IconButton
                icon={X}
                label={t("Clear search")}
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
              />
            ) : (
              <kbd>Ctrl K</kbd>
            )}
          </div>
        </header>
        <div className="list-tools">
          <span>
            {query ? countMatches(filtered.length) : view === "trash" ? t("DELETED") : t("NOTES")}
          </span>
          <button
            type="button"
            className="sort-control"
            aria-haspopup="menu"
            aria-expanded={menu?.label === t("Sort")}
            aria-label={t("Sort notes")}
            data-tip={t("Sort notes")}
            onClick={(e) =>
              openBelow(e, {
                align: "end",
                label: t("Sort"),
                items: (
                  [
                    ["updated", t("Last changed")],
                    ["created", t("Last created")],
                    ["title", t("Title A–Z")],
                  ] satisfies [SortOrder, string][]
                ).map(([value, label]) => ({
                  label,
                  checked: sort === value,
                  onSelect: () => setSort(value),
                })),
              })
            }
          >
            <ArrowUpDown size={13} />
            <span>
              {
                { updated: t("Last changed"), created: t("Last created"), title: t("Title A–Z") }[
                  sort
                ]
              }
            </span>
            <ChevronDown size={12} />
          </button>
        </div>
        <div className="note-list">
          {filtered.length ? (
            filtered.map((note) => (
              <button
                className={`note-preview ${selected?.id === note.id ? "selected" : ""}`}
                key={note.id}
                {...(note.trashed ? {} : dragSource({ note }))}
                onClick={() => chooseNote(note)}
                onContextMenu={(e) => {
                  setSelectedId(note.id);
                  openFrom(e, {
                    items: noteItems(note),
                    label: note.title || t("Untitled note"),
                  });
                }}
                aria-current={selected?.id === note.id ? "true" : undefined}
              >
                <div className="preview-title">
                  <h2 data-tip={note.title || t("Untitled note")} data-tip-clipped="">
                    {note.title || t("Untitled note")}
                  </h2>
                  {note.favorite && <Star size={13} className="star-filled" />}
                </div>
                <p>{plainText(note.body) || t("No text")}</p>
                <div className="preview-meta">
                  <span>{dateLabel(note.updated_at)}</span>
                  <span aria-hidden="true" className="meta-separator" />
                  <span>
                    {folders.find((f) => f.id === note.folder_id)?.name || t("No folder")}
                  </span>
                </div>
              </button>
            ))
          ) : (
            <div className="list-empty">
              <Search size={27} />
              <h2>
                {query
                  ? t("No matches yet")
                  : view === "trash"
                    ? t("The trash is empty")
                    : t("No notes")}
              </h2>
              <p>
                {query
                  ? t("Try another word or choose another view.")
                  : view === "favorites"
                    ? t("Star a note and you will find it here.")
                    : view === "trash"
                      ? t("Deleted notes end up here.")
                      : t("Create your first note here.")}
              </p>
              {query ? (
                <button className="text-button" onClick={() => setQuery("")}>
                  {t("Clear search")}
                </button>
              ) : (
                !["trash", "favorites"].includes(view) && (
                  <button className="text-button" onClick={createNote}>
                    {t("Create note")}
                  </button>
                )
              )}
            </div>
          )}
        </div>
        <footer className="list-footer">
          <span>{countNotes(filtered.length)}</span>
          {update.status !== "idle" && update.version && (
            <button
              className="text-button update-button"
              disabled={update.status === "installing"}
              title={update.error ?? t("Downloads the new version and restarts Noot.")}
              onClick={() => void update.install()}
            >
              {update.status === "installing"
                ? t("Updating… {percent}%", {
                    percent: Math.round((update.progress ?? 0) * 100),
                  })
                : update.status === "error"
                  ? t("Update failed. Try again")
                  : t("Update to {version}", { version: update.version })}
            </button>
          )}
          <IconButton icon={Plus} label={t("New note")} keys="Ctrl N" onClick={createNote} />
        </footer>
      </section>

      <main className="workspace" aria-label={t("Writing area")}>
        <header className="workspace-header">
          <div className="breadcrumb">
            <span className="mobile-back">
              <IconButton
                icon={ArrowLeft}
                label={t("Back to notes")}
                onClick={() => setMobileEditor(false)}
              />
            </span>
            <IconButton
              icon={focusMode ? Menu : PanelLeftClose}
              label={focusMode ? t("Show side panels") : t("Focus mode")}
              onClick={() => setFocusMode(!focusMode)}
            />
            <span className="breadcrumb-folder">
              <FolderOpen size={15} />
              <span data-tip={noteFolderPath.map((f) => f.name).join(" / ")} data-tip-clipped="">
                {noteFolderPath.map((f) => f.name).join(" / ") || t("No folder")}
              </span>
            </span>
            <ChevronRight size={13} />
            <span
              className="breadcrumb-note"
              data-tip={selected?.title || t("Note")}
              data-tip-clipped=""
            >
              {selected?.title || t("Note")}
            </span>
          </div>
          <div className="workspace-actions">
            <span
              className={`save-status ${saveState}`}
              role="status"
              data-tip={
                saveState === "error"
                  ? t("Could not save")
                  : saveState === "saved"
                    ? t("Everything is saved. Save now")
                    : t("Saving…")
              }
              data-keys={saveState === "saved" ? "Ctrl S" : undefined}
            >
              {saveState === "saving" || saveState === "pending" ? (
                <LoaderCircle size={13} className="spin" />
              ) : saveState === "error" ? (
                <CircleHelp size={13} />
              ) : (
                <CheckCheck size={14} />
              )}
              <span>
                {saveState === "saved"
                  ? t("All changes saved")
                  : saveState === "error"
                    ? t("Could not save")
                    : t("Saving…")}
              </span>
            </span>
            {selected && (
              <>
                <span className="toolbar-divider" />
                <IconButton
                  icon={Star}
                  label={selected.favorite ? t("Remove from favorites") : t("Add to favorites")}
                  aria-pressed={selected.favorite}
                  onClick={() => updateNote(selected.id, { favorite: !selected.favorite })}
                />
                <IconButton
                  icon={MoreHorizontal}
                  label={t("More options")}
                  aria-haspopup="menu"
                  aria-expanded={menu?.label === t("Note options")}
                  onClick={(e) =>
                    openBelow(e, {
                      align: "end",
                      items: noteItems(selected).filter(
                        (i) => !("label" in i) || i.label !== t("Open"),
                      ),
                      label: t("Note options"),
                    })
                  }
                />
              </>
            )}
          </div>
        </header>
        {saveState === "error" && (
          <div className="error-banner" role="alert">
            <span>
              {t("Your changes are not saved.")} {saveError}
            </span>
            <button onClick={() => flush().catch(() => {})}>{t("Try again")}</button>
          </div>
        )}
        {selected ? (
          <>
            {selected.trashed && (
              <div className="trash-banner">
                <span>{t("This note is in the trash.")}</span>
                <button onClick={() => restoreNote(selected)}>
                  <Undo2 size={15} />
                  {t("Restore")}
                </button>
                <button
                  className="danger-text"
                  onClick={() => setDialog({ type: "deleteNote", note: selected })}
                >
                  {t("Delete for good")}
                </button>
              </div>
            )}
            <div
              className="document-scroll"
              key={selected.id}
              ref={scrollRef}
              onScroll={rememberScroll}
            >
              <article className="document">
                <textarea
                  ref={titleRef}
                  className="note-title"
                  aria-label={t("Note title")}
                  placeholder={t("Untitled note")}
                  rows={1}
                  maxLength={300}
                  value={selected.title}
                  readOnly={selected.trashed}
                  onChange={(e) =>
                    updateNote(selected.id, { title: e.target.value.replace(/\n/g, " ") })
                  }
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" ||
                      (e.key === "ArrowDown" &&
                        e.currentTarget.selectionStart === e.currentTarget.value.length)
                    ) {
                      e.preventDefault();
                      editorHandle.current?.focus();
                    }
                  }}
                />
                <div className="document-meta">
                  <span>
                    <Clock3 size={13} />
                    {t("Changed {date}", { date: dateLabel(selected.updated_at) })}
                  </span>
                  <span aria-hidden="true" className="meta-separator" />
                  <button
                    type="button"
                    className="folder-picker"
                    aria-haspopup="menu"
                    aria-expanded={menu?.label === t("Move to folder")}
                    aria-label={t("Move note to folder")}
                    data-tip={t("Move to folder")}
                    disabled={selected.trashed}
                    onClick={(e) =>
                      openBelow(e, { items: folderChoices(selected), label: t("Move to folder") })
                    }
                  >
                    <Folder size={13} />
                    <span>{noteFolder?.name || t("No folder")}</span>
                    <ChevronDown size={12} />
                  </button>
                </div>
                <RichEditor
                  value={selected.body}
                  readOnly={selected.trashed}
                  onChange={(body) => updateNote(selected.id, { body })}
                  openMenu={openMenu}
                  notify={notify}
                  requestLink={requestLink}
                  openLink={openLink}
                  handle={editorHandle}
                />
              </article>
            </div>
            <footer className="document-footer">
              <span>
                {countWords(wordsIn(selected.body))}
                <span aria-hidden="true" className="meta-separator" />
                {countCharacters([...plainText(selected.body)].length)}
              </span>
              <button onClick={() => setDialog({ type: "shortcuts" })}>
                <CircleHelp size={14} />
                <span>{t("Keyboard shortcuts")}</span>
              </button>
            </footer>
          </>
        ) : (
          <div className="workspace-empty">
            <h2>{t("No note selected")}</h2>
            <p>
              {query
                ? t("Choose another search word to find your note.")
                : t("Choose a note or create a new one.")}
            </p>
            <button className="primary-button" onClick={createNote}>
              <Plus size={16} />
              {t("New note")}
            </button>
            <span className="empty-shortcut">
              {t("or press")} <kbd>Ctrl</kbd> + <kbd>N</kbd>
            </span>
          </div>
        )}
      </main>
      {toast && <Toast key={toast.id} toast={toast} onClose={() => setToast(null)} />}
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={importFile}
      />
      <input
        ref={legacyRef}
        type="file"
        multiple
        accept=".db"
        className="hidden"
        onChange={importLegacyFiles}
      />

      {dialog?.type === "folder" && (
        <FolderDialog
          folder={dialog.folder}
          parent={dialog.parent}
          busy={busy}
          onSave={saveFolder}
          onDelete={(folder) => setDialog({ type: "deleteFolder", folder })}
          onClose={() => !busy && setDialog(null)}
        />
      )}
      {(dialog?.type === "deleteFolder" ||
        dialog?.type === "deleteNote" ||
        dialog?.type === "import") && (
        <ConfirmDialog
          action={dialog}
          folders={folders}
          busy={busy}
          onConfirm={confirmAction}
          onClose={() => !busy && setDialog(null)}
        />
      )}
      {dialog?.type === "settings" && (
        <SettingsDialog
          theme={theme}
          onTheme={setTheme}
          fontSize={fontSize}
          onFontSize={setFontSize}
          checkUpdates={checkUpdates}
          onCheckUpdates={setCheckUpdates}
          busy={busy}
          onExport={exportBackup}
          onImport={() => fileRef.current?.click()}
          onImportLegacy={importLegacy}
          onClose={() => setDialog(null)}
        />
      )}
      {menu && <PopupMenu {...menu} onClose={closeMenu} />}
      <Tooltip />
      {dialog?.type === "link" && (
        <LinkDialog
          current={dialog.current}
          onApply={(input) => {
            const apply = dialog.apply;
            setDialog(null);
            requestAnimationFrame(() => apply(input));
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
    </div>
  );
}
