import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  ButtonHTMLAttributes,
  ChangeEvent,
  CSSProperties,
  DragEvent as ReactDragEvent,
  FormEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  UIEvent,
} from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  ArrowUpDown,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Info,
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
  Moon,
  MoreHorizontal,
  Pencil,
  PanelLeftClose,
  Plus,
  Search,
  Settings2,
  Star,
  Sun,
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
import { safeHref } from "./richtext";
import type {
  Backup,
  BuiltInView,
  // Folder is also an icon from lucide-react.
  Folder as FolderData,
  Note,
  Notify,
  Place,
  Snapshot,
  SortOrder,
  Theme,
  ToastKind,
  View,
} from "./types";

const DEV = import.meta.env?.DEV;

const labels: Record<string, string> = {
  all: "Alla anteckningar",
  favorites: "Favoriter",
  recent: "Senaste",
  trash: "Papperskorg",
  unfiled: "Utan mapp",
};
// Each group is a title and its rows; a row is a label and one or more key combinations.
const shortcutGroups: [string, [string, ...string[]][]][] = [
  [
    "Appen",
    [
      ["Ny anteckning", "Ctrl N"],
      ["Sök i aktuell vy", "Ctrl K"],
      ["Spara direkt", "Ctrl S"],
      ["Stäng dialog eller meny", "Esc"],
    ],
  ],
  [
    "Text",
    [
      ["Fetstil", "Ctrl B"],
      ["Kursiv", "Ctrl I"],
      ["Understruken", "Ctrl U"],
      ["Genomstruken", "Ctrl Shift X"],
      ["Rensa formatering", "Ctrl Mellanslag"],
    ],
  ],
  [
    "Stycken",
    [
      ["Rubrik 1, 2 eller 3", "Ctrl 1", "Ctrl 2", "Ctrl 3"],
      ["Brödtext", "Ctrl 0"],
      ["Numrerad lista", "Ctrl Shift 7"],
      ["Punktlista", "Ctrl Shift 8"],
      ["Checklista", "Ctrl Shift 9"],
      ["Bocka av punkt", "Ctrl Enter"],
      ["Ändra indrag i lista", "Tab", "Shift Tab"],
    ],
  ],
  [
    "Redigering",
    [
      ["Ångra", "Ctrl Z"],
      ["Gör om", "Ctrl Y"],
      ["Lägg till eller redigera länk", "Ctrl L"],
      ["Öppna länk", "Ctrl Klick"],
      ["Klistra in utan format", "Ctrl Shift V"],
    ],
  ],
];
const dateLabel = (value: number) =>
  new Intl.DateTimeFormat("sv-SE", { day: "numeric", month: "short" }).format(value);
const countWords = (body: string) => plainText(body).split(/\s+/).filter(Boolean).length;

/** The element an event happened in that matches selector, if the target is an element. */
const closestTo = (target: EventTarget | null, selector: string) =>
  target instanceof Element ? target.closest(selector) : null;
/** Whether a note's folder is in a set of folder ids. Notes without a folder are in none. */
const inFolders = (family: Set<string>, folderId: string | null) =>
  folderId !== null && family.has(folderId);

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon;
  label: string;
  keys?: string;
};

function IconButton({ icon: Icon, label, keys, children, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      className="icon-button"
      data-tip={label}
      data-keys={keys}
      aria-label={label}
      {...props}
    >
      {Icon && <Icon size={17} strokeWidth={1.7} />}
      {children}
    </button>
  );
}

interface ModalProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}

function Modal({ title, children, onClose, wide = false }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Focus can only be on an HTML element here, so it can be given back on close.
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    // showModal focuses the close button, so move on to the text field if there is one.
    const field = dialog.querySelector<HTMLInputElement>(".text-input");
    field?.focus();
    field?.select();
    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      <header className="modal-header">
        <h2>{title}</h2>
        <IconButton icon={X} label="Stäng dialog" keys="Esc" onClick={onClose} />
      </header>
      {children}
    </dialog>
  );
}

/** The dialog that is open, and what it is about. */
type Dialog =
  | { type: "folder"; folder?: FolderData; parent?: string; moveNote?: string }
  | { type: "deleteFolder"; folder: FolderData }
  | { type: "deleteNote"; note: Note }
  | { type: "import"; imported: Backup; fileName: string }
  | { type: "link"; current: string; apply: (input: string) => void }
  | { type: "settings" }
  | { type: "shortcuts" };

/** A menu that is open: everything Menu takes except onClose, which App adds. */
type OpenMenu = Omit<MenuProps, "onClose">;

/** What is being dragged. */
type DragItem = { folder: FolderData; note?: undefined } | { note: Note; folder?: undefined };

type SaveState = "saved" | "pending" | "saving" | "error";

export default function App() {
  const [data, setData] = useState<Snapshot | null>(null);
  const dataRef = useRef<Snapshot | null>(null);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<View>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortOrder>("updated");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState<{ message: string; kind: ToastKind; id: number } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [folderName, setFolderName] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [mobileEditor, setMobileEditor] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [narrowNav, setNarrowNav] = useState(() => matchMedia("(max-width: 980px)").matches);
  const sidebarRef = useRef<HTMLElement>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem("noot-next.collapsed") ?? "null");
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
    () => (localStorage.getItem("noot-next.theme") as Theme | null) || "light",
  );
  const [fontSize, setFontSize] = useState(() =>
    Math.min(20, Math.max(14, Number(localStorage.getItem("noot-next.fontSize")) || 16)),
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const editorHandle = useRef<EditorHandle>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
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
    localStorage.setItem("noot-next.theme", theme);
  }, [theme]);
  useEffect(() => {
    localStorage.setItem("noot-next.fontSize", String(fontSize));
  }, [fontSize]);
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
      place.current = resolvePlace(readPlace(), result, Object.keys(labels));
      replaceData(result);
      setView(place.current.view);
      setSelectedId(place.current.note);
      setMobileEditor(place.current.editor);
    } catch (error) {
      setLoadError(String(error));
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
        setSaveError(String(error));
        throw error;
      } finally {
        saving.current = null;
      }
    })();
    return saving.current;
  }, []);

  useEffect(() => {
    localStorage.setItem("noot-next.collapsed", JSON.stringify([...collapsed]));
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
              notify("Appen hålls öppen eftersom dina ändringar inte kunde sparas.", "error");
            }
          });
          if (cancelled) unlisten();
          else dispose = unlisten;
        })
        .catch((error) => notify(String(error), "error"));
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
      notify(`Det gick inte att slutföra: ${String(error)}`, "error");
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
  const viewTitle = currentFolder?.name || labels[view] || "Anteckningar";
  const searchIndex = useMemo(
    () =>
      new Map(notes.map((n) => [n.id, `${n.title}\n${plainText(n.body)}`.toLocaleLowerCase("sv")])),
    [notes],
  );
  // A folder also shows the notes in its subfolders.
  const viewFolders = useMemo(() => folderFamily(folders, view), [folders, view]);
  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("sv");
    return notes
      .filter((n) => {
        if (view === "trash" ? !n.trashed : n.trashed) return false;
        if (view === "favorites" && !n.favorite) return false;
        if (view === "unfiled" && n.folder_id) return false;
        if (!labels[view] && !inFolders(viewFolders, n.folder_id)) return false;
        return !term || !!searchIndex.get(n.id)?.includes(term);
      })
      .sort((a, b) =>
        sort === "title"
          ? (a.title || "Namnlös anteckning").localeCompare(b.title || "Namnlös anteckning", "sv")
          : sort === "created"
            ? b.created_at - a.created_at
            : b.updated_at - a.updated_at,
      );
  }, [notes, view, viewFolders, query, sort, searchIndex]);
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

  const saveFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (dialog?.type !== "folder" || !folderName.trim() || busy) return;
    await run(async () => {
      const folder: FolderData = {
        id: dialog.folder?.id || newId(),
        name: folderName.trim(),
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
      notify(dialog.folder ? "Mappen har bytt namn." : "Mappen är skapad.");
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
      notify(target ? `Flyttad till ”${target.name}”.` : "Flyttad till översta nivån.");
    });
  };

  // Drag and drop: folders and notes can be dropped on a folder, folders also on the
  // heading (top level) and notes on "Utan mapp". The target is null for both of those.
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
        if (path) notify("Säkerhetskopian är sparad.");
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
      if (file.size > 20_000_000) throw new Error("Filen får vara högst 20 MB.");
      const imported = prepareBackup(JSON.parse(await file.text()));
      setDialog({ type: "import", imported, fileName: file.name });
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
        notify("Mappen togs bort. Anteckningarna finns kvar.");
      } else if (dialog?.type === "deleteNote") {
        await ipc.deleteNote(dialog.note.id);
        replaceData({
          ...snapshot(),
          notes: snapshot().notes.filter((n) => n.id !== dialog.note.id),
        });
        notify("Anteckningen har raderats permanent.");
      } else if (dialog?.type === "import") {
        await ipc.importBackup(dialog.imported);
        const result = await ipc.getSnapshot();
        replaceData(result);
        chooseView("all");
        setSelectedId(dialog.imported.notes[0]?.id || null);
        notify(`${dialog.imported.notes.length} anteckningar importerades.`);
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
      if (ipc.native) ipc.openLink(href).catch((error) => notify(String(error), "error"));
      else window.open(href, "_blank", "noopener,noreferrer");
    },
    [notify],
  );
  const requestLink = useCallback((current: string, apply: (input: string) => void) => {
    setLinkUrl(current);
    setDialog({ type: "link", current, apply });
  }, []);

  const duplicateNote = (note: Note) => {
    const copy: Note = {
      ...note,
      id: newId(),
      title: `${note.title || "Namnlös anteckning"} (kopia)`,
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
        if (path) notify("Anteckningen är exporterad.");
      } else
        download(
          `# ${note.title}\n\n${note.body}`,
          `${(note.title || "anteckning").replace(/[<>:"/\\|?*]/g, "-")}.md`,
          "text/markdown",
        );
    });
  const trashNote = (note: Note) => {
    updateNote(note.id, { trashed: true });
    notify("Flyttad till papperskorgen. Du kan återställa den där.");
  };
  const restoreNote = (note: Note) => {
    updateNote(note.id, { trashed: false });
    notify("Anteckningen har återställts.");
  };
  const folderChoices = (note: Note): MenuItem[] => [
    {
      label: "Utan mapp",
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
      label: "Ny mapp…",
      icon: Plus,
      onSelect: () => {
        setFolderName("");
        setDialog({ type: "folder", moveNote: note.id });
      },
    },
  ];
  const noteItems = (note: Note): MenuItem[] =>
    note.trashed
      ? [
          { label: "Öppna", icon: FileText, onSelect: () => chooseNote(note) },
          { type: "separator" },
          { label: "Återställ", icon: Undo2, onSelect: () => restoreNote(note) },
          { label: "Exportera Markdown", icon: ArrowDownToLine, onSelect: () => exportNote(note) },
          { type: "separator" },
          {
            label: "Radera permanent…",
            icon: Trash2,
            danger: true,
            onSelect: () => setDialog({ type: "deleteNote", note }),
          },
        ]
      : [
          { label: "Öppna", icon: FileText, onSelect: () => chooseNote(note) },
          {
            label: note.favorite ? "Ta bort från favoriter" : "Lägg till i favoriter",
            icon: Star,
            onSelect: () => updateNote(note.id, { favorite: !note.favorite }),
          },
          { label: "Flytta till", icon: FolderInput, items: folderChoices(note) },
          { type: "separator" },
          { label: "Duplicera", icon: Copy, onSelect: () => duplicateNote(note) },
          { label: "Exportera Markdown", icon: ArrowDownToLine, onSelect: () => exportNote(note) },
          {
            label: "Kopiera som text",
            icon: CopyIcon,
            onSelect: () =>
              navigator.clipboard
                .writeText(`${note.title}\n\n${plainText(note.body)}`.trim())
                .then(() => notify("Kopierad."))
                .catch(() => notify("Kunde inte kopiera.", "error")),
          },
          { type: "separator" },
          {
            label: "Flytta till papperskorg",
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
        label: "Översta nivån",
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
    { label: "Ny anteckning här", icon: FilePlus, onSelect: () => createNote(folder.id) },
    {
      label: "Ny undermapp…",
      icon: FolderPlus,
      onSelect: () => {
        setFolderName("");
        setDialog({ type: "folder", parent: folder.id });
      },
    },
    { label: "Flytta till", icon: FolderInput, items: parentChoices(folder) },
    { type: "separator" },
    {
      label: "Byt namn…",
      icon: Pencil,
      onSelect: () => {
        setFolderName(folder.name);
        setDialog({ type: "folder", folder });
      },
    },
    {
      label: "Ta bort mapp…",
      icon: Trash2,
      danger: true,
      onSelect: () => setDialog({ type: "deleteFolder", folder }),
    },
  ];
  const viewItems = (id: View): MenuItem[] => [
    { label: "Öppna", icon: FileText, onSelect: () => chooseView(id) },
    { label: "Ny anteckning", icon: FilePlus, onSelect: () => createNote(id) },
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
          label: "Text",
        });
        return;
      }
      const text = getSelection()?.toString();
      if (text) {
        e.preventDefault();
        setMenu({
          x: e.clientX,
          y: e.clientY,
          label: "Markering",
          items: [
            {
              label: "Kopiera",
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
        <h1>{loadError ? "Kunde inte öppna anteckningarna" : "Öppnar Noot"}</h1>
        {loadError ? (
          <>
            <p>{loadError}</p>
            <button className="primary-button" onClick={load}>
              Försök igen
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
          aria-label="Stäng navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        ref={sidebarRef}
        inert={narrowNav && !sidebarOpen}
        className={`sidebar ${sidebarOpen ? "is-open" : ""}`}
        aria-label="Huvudnavigation"
      >
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            chooseView("all");
          }}
          aria-label="Noot, alla anteckningar"
        >
          <img src="/noot.svg" alt="" />
          <span>noot</span>
          <span className="version-label">{version.replace(/\.0$/, "")}</span>
        </a>
        <button className="new-note" onClick={createNote}>
          <Plus size={18} />
          <span>Ny anteckning</span>
          <kbd>Ctrl N</kbd>
        </button>
        <nav className="main-nav" aria-label="Anteckningsvyer">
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
              onContextMenu={(e) => openFrom(e, { items: viewItems(id), label: labels[id] })}
            >
              <Icon size={18} strokeWidth={1.6} />
              <span>{labels[id]}</span>
              {count != null && <span className="nav-count">{count}</span>}
            </button>
          ))}
        </nav>
        <section className="folders-section">
          <div
            className={`section-label ${dropTarget === "top" ? "drop-target" : ""}`}
            {...dropZone("top", null, "folder")}
          >
            <span>MINA MAPPAR</span>
            <IconButton
              icon={Plus}
              label="Skapa mapp"
              onClick={() => {
                setFolderName("");
                setDialog({ type: "folder" });
              }}
            />
          </div>
          <nav aria-label="Mappar">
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
                      aria-label={`${open ? "Fäll ihop" : "Fäll ut"} ${folder.name}`}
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
                openFrom(e, { items: viewItems("unfiled"), label: "Utan mapp" })
              }
            >
              <FileText size={17} strokeWidth={1.6} />
              <span>Utan mapp</span>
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
                label: "Papperskorg",
                items: [{ label: "Öppna", icon: Trash2, onSelect: () => chooseView("trash") }],
              })
            }
          >
            <Trash2 size={17} strokeWidth={1.6} />
            <span>Papperskorg</span>
            {notes.some((n) => n.trashed) && (
              <span className="folder-count">{notes.filter((n) => n.trashed).length}</span>
            )}
          </button>
          <button className="nav-item" onClick={() => setDialog({ type: "settings" })}>
            <Settings2 size={17} strokeWidth={1.6} />
            <span>Inställningar</span>
          </button>
        </div>
      </aside>

      <section className="note-panel" aria-label="Anteckningslista">
        <header className="list-header">
          <div className="list-heading">
            <IconButton icon={Menu} label="Öppna navigation" onClick={() => setSidebarOpen(true)} />
            <h1 data-tip={viewTitle} data-tip-clipped="">
              {viewTitle}
            </h1>
            <span className="heading-count">{filtered.length}</span>
            {currentFolder && (
              <IconButton
                icon={MoreHorizontal}
                label="Hantera mapp"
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
              aria-label="Sök anteckningar"
              placeholder="Sök i den här vyn…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setMobileEditor(false);
              }}
            />
            {query ? (
              <IconButton
                icon={X}
                label="Rensa sökning"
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
            {query ? `${filtered.length} träffar` : view === "trash" ? "BORTTAGNA" : "ANTECKNINGAR"}
          </span>
          <button
            type="button"
            className="sort-control"
            aria-haspopup="menu"
            aria-expanded={menu?.label === "Sortera"}
            aria-label="Sortera anteckningar"
            data-tip="Sortera anteckningar"
            onClick={(e) =>
              openBelow(e, {
                align: "end",
                label: "Sortera",
                items: (
                  [
                    ["updated", "Senast ändrad"],
                    ["created", "Senast skapad"],
                    ["title", "Titel A–Ö"],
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
              {{ updated: "Senast ändrad", created: "Senast skapad", title: "Titel A–Ö" }[sort]}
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
                    label: note.title || "Namnlös anteckning",
                  });
                }}
                aria-current={selected?.id === note.id ? "true" : undefined}
              >
                <div className="preview-title">
                  <h2 data-tip={note.title || "Namnlös anteckning"} data-tip-clipped="">
                    {note.title || "Namnlös anteckning"}
                  </h2>
                  {note.favorite && <Star size={13} className="star-filled" />}
                </div>
                <p>{plainText(note.body) || "Ingen text"}</p>
                <div className="preview-meta">
                  <span>{dateLabel(note.updated_at)}</span>
                  <span aria-hidden="true" className="meta-separator" />
                  <span>{folders.find((f) => f.id === note.folder_id)?.name || "Utan mapp"}</span>
                </div>
              </button>
            ))
          ) : (
            <div className="list-empty">
              <Search size={27} />
              <h2>
                {query
                  ? "Inga träffar ännu"
                  : view === "trash"
                    ? "Papperskorgen är tom"
                    : "Inga anteckningar"}
              </h2>
              <p>
                {query
                  ? "Prova ett annat ord eller välj en annan vy."
                  : view === "favorites"
                    ? "Stjärnmarkera en anteckning så hittar du den här."
                    : view === "trash"
                      ? "Borttagna anteckningar hamnar här."
                      : "Skapa din första anteckning här."}
              </p>
              {query ? (
                <button className="text-button" onClick={() => setQuery("")}>
                  Rensa sökning
                </button>
              ) : (
                !["trash", "favorites"].includes(view) && (
                  <button className="text-button" onClick={createNote}>
                    Skapa anteckning
                  </button>
                )
              )}
            </div>
          )}
        </div>
        <footer className="list-footer">
          <span>{filtered.length} anteckningar</span>
          <IconButton icon={Plus} label="Ny anteckning" keys="Ctrl N" onClick={createNote} />
        </footer>
      </section>

      <main className="workspace" aria-label="Skrivyta">
        <header className="workspace-header">
          <div className="breadcrumb">
            <span className="mobile-back">
              <IconButton
                icon={ArrowLeft}
                label="Tillbaka till anteckningar"
                onClick={() => setMobileEditor(false)}
              />
            </span>
            <IconButton
              icon={focusMode ? Menu : PanelLeftClose}
              label={focusMode ? "Visa sidopaneler" : "Fokusläge"}
              onClick={() => setFocusMode(!focusMode)}
            />
            <span className="breadcrumb-folder">
              <FolderOpen size={15} />
              <span data-tip={noteFolderPath.map((f) => f.name).join(" / ")} data-tip-clipped="">
                {noteFolderPath.map((f) => f.name).join(" / ") || "Utan mapp"}
              </span>
            </span>
            <ChevronRight size={13} />
            <span
              className="breadcrumb-note"
              data-tip={selected?.title || "Anteckning"}
              data-tip-clipped=""
            >
              {selected?.title || "Anteckning"}
            </span>
          </div>
          <div className="workspace-actions">
            <span
              className={`save-status ${saveState}`}
              role="status"
              data-tip={
                saveState === "error"
                  ? "Kunde inte spara"
                  : saveState === "saved"
                    ? "Allt är sparat. Spara direkt"
                    : "Sparar…"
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
                  ? "Alla ändringar sparade"
                  : saveState === "error"
                    ? "Kunde inte spara"
                    : "Sparar…"}
              </span>
            </span>
            {selected && (
              <>
                <span className="toolbar-divider" />
                <IconButton
                  icon={Star}
                  label={selected.favorite ? "Ta bort från favoriter" : "Lägg till i favoriter"}
                  aria-pressed={selected.favorite}
                  onClick={() => updateNote(selected.id, { favorite: !selected.favorite })}
                />
                <IconButton
                  icon={MoreHorizontal}
                  label="Fler alternativ"
                  aria-haspopup="menu"
                  aria-expanded={menu?.label === "Anteckningsalternativ"}
                  onClick={(e) =>
                    openBelow(e, {
                      align: "end",
                      items: noteItems(selected).filter(
                        (i) => !("label" in i) || i.label !== "Öppna",
                      ),
                      label: "Anteckningsalternativ",
                    })
                  }
                />
              </>
            )}
          </div>
        </header>
        {saveState === "error" && (
          <div className="error-banner" role="alert">
            <span>Ändringarna är inte sparade. {saveError}</span>
            <button onClick={() => flush().catch(() => {})}>Försök igen</button>
          </div>
        )}
        {selected ? (
          <>
            {selected.trashed && (
              <div className="trash-banner">
                <span>Den här anteckningen ligger i papperskorgen.</span>
                <button onClick={() => restoreNote(selected)}>
                  <Undo2 size={15} />
                  Återställ
                </button>
                <button
                  className="danger-text"
                  onClick={() => setDialog({ type: "deleteNote", note: selected })}
                >
                  Radera permanent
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
                  aria-label="Anteckningens titel"
                  placeholder="Namnlös anteckning"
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
                    Ändrad {dateLabel(selected.updated_at)}
                  </span>
                  <span aria-hidden="true" className="meta-separator" />
                  <button
                    type="button"
                    className="folder-picker"
                    aria-haspopup="menu"
                    aria-expanded={menu?.label === "Flytta till mapp"}
                    aria-label="Flytta anteckning till mapp"
                    data-tip="Flytta till mapp"
                    disabled={selected.trashed}
                    onClick={(e) =>
                      openBelow(e, { items: folderChoices(selected), label: "Flytta till mapp" })
                    }
                  >
                    <Folder size={13} />
                    <span>{noteFolder?.name || "Utan mapp"}</span>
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
                {countWords(selected.body)} ord
                <span aria-hidden="true" className="meta-separator" />
                {[...plainText(selected.body)].length} tecken
              </span>
              <button onClick={() => setDialog({ type: "shortcuts" })}>
                <CircleHelp size={14} />
                <span>Kortkommandon</span>
              </button>
            </footer>
          </>
        ) : (
          <div className="workspace-empty">
            <h2>Ingen anteckning vald</h2>
            <p>
              {query
                ? "Välj ett annat sökord för att hitta din anteckning."
                : "Välj en anteckning eller skapa en ny."}
            </p>
            <button className="primary-button" onClick={createNote}>
              <Plus size={16} />
              Ny anteckning
            </button>
            <span className="empty-shortcut">
              eller tryck <kbd>Ctrl</kbd> + <kbd>N</kbd>
            </span>
          </div>
        )}
      </main>
      {toast && (
        <div
          key={toast.id}
          className={`toast ${toast.kind}`}
          role={toast.kind === "error" ? "alert" : "status"}
        >
          {toast.kind === "error" ? (
            <CircleAlert size={16} />
          ) : toast.kind === "info" ? (
            <Info size={16} />
          ) : (
            <Check size={16} />
          )}
          <span>{toast.message}</span>
          <IconButton icon={X} label="Stäng meddelande" onClick={() => setToast(null)} />
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={importFile}
      />

      {dialog?.type === "folder" && (
        <Modal
          title={dialog.folder ? "Hantera mapp" : dialog.parent ? "Ny undermapp" : "Ny mapp"}
          onClose={() => !busy && setDialog(null)}
        >
          <form onSubmit={saveFolder}>
            <label className="field-label" htmlFor="folder-name">
              Mappnamn
            </label>
            <input
              id="folder-name"
              className="text-input"
              autoFocus
              maxLength={80}
              required
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Till exempel Resor"
            />
            <div className="modal-actions">
              {dialog.folder && (
                <button
                  type="button"
                  className="text-button danger-text"
                  onClick={() =>
                    dialog.folder && setDialog({ type: "deleteFolder", folder: dialog.folder })
                  }
                >
                  Ta bort mapp
                </button>
              )}
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Avbryt
              </button>
              <button className="primary-button" disabled={busy || !folderName.trim()}>
                {busy ? "Sparar…" : dialog.folder ? "Spara namn" : "Skapa mapp"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {(dialog?.type === "deleteFolder" ||
        dialog?.type === "deleteNote" ||
        dialog?.type === "import") && (
        <Modal
          title={
            dialog.type === "deleteFolder"
              ? "Ta bort mappen?"
              : dialog.type === "deleteNote"
                ? "Radera anteckningen permanent?"
                : "Importera säkerhetskopia?"
          }
          onClose={() => !busy && setDialog(null)}
        >
          <p className="modal-description">
            {dialog.type === "deleteFolder"
              ? `Mappen ”${dialog.folder.name}” tas bort. Undermappar och anteckningar behålls och flyttas ${folderPath(folders, dialog.folder.id).length > 1 ? `till ”${folderPath(folders, dialog.folder.id).at(-2)?.name}”` : "upp till översta nivån"}.`
              : dialog.type === "deleteNote"
                ? `”${dialog.note.title || "Namnlös anteckning"}” raderas permanent. Det går inte att ångra.`
                : `${dialog.imported.notes.length} anteckningar och ${dialog.imported.folders.length} mappar läggs till från ${dialog.fileName}. Dina befintliga anteckningar behålls. Importen skapar nya kopior.`}
          </p>
          <div className="modal-actions">
            <button className="secondary-button" disabled={busy} onClick={() => setDialog(null)}>
              Avbryt
            </button>
            <button
              className={dialog.type === "import" ? "primary-button" : "danger-button"}
              disabled={busy}
              onClick={confirmAction}
            >
              {busy ? "Arbetar…" : dialog.type === "import" ? "Importera" : "Ta bort"}
            </button>
          </div>
        </Modal>
      )}
      {dialog?.type === "settings" && (
        <Modal title="Inställningar" wide onClose={() => setDialog(null)}>
          <div className="setting-row">
            <div>
              <strong>Utseende</strong>
              <span>Välj ljus eller mörk arbetsyta.</span>
            </div>
            <div className="theme-switch">
              <button
                aria-pressed={theme === "light"}
                className={theme === "light" ? "active" : ""}
                onClick={() => setTheme("light")}
              >
                <Sun size={16} />
                Ljust
              </button>
              <button
                aria-pressed={theme === "dark"}
                className={theme === "dark" ? "active" : ""}
                onClick={() => setTheme("dark")}
              >
                <Moon size={16} />
                Mörkt
              </button>
            </div>
          </div>
          <div className="setting-row">
            <div>
              <label htmlFor="font-size">
                <strong>Textstorlek</strong>
              </label>
              <span>För texten i dina anteckningar.</span>
            </div>
            <div className="font-range">
              <input
                id="font-size"
                type="range"
                min="14"
                max="20"
                style={{ "--fill": `${((fontSize - 14) / 6) * 100}%` } as CSSProperties}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
              />
              <span>{fontSize} px</span>
            </div>
          </div>
          <div className="settings-section">
            <h3>Säkerhetskopiering</h3>
            <p>
              {ipc.native
                ? "Anteckningarna sparas lokalt i en SQLite-databas. Exportera en säkerhetskopia för att spara en extra kopia eller flytta till en annan dator."
                : "Det här är webbförhandsvisningen. Anteckningarna sparas i webbläsaren, separat från skrivbordsappen. Exportera dem innan du rensar webbläsardata."}
            </p>
            <div className="backup-actions">
              <button className="secondary-button" disabled={busy} onClick={exportBackup}>
                <ArrowDownToLine size={16} />
                Exportera säkerhetskopia
              </button>
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
              >
                <ArrowUpFromLine size={16} />
                Importera
              </button>
            </div>
          </div>
          <div className="settings-about">
            <img src="/noot.svg" width="28" height="28" alt="" />
            <span>
              Noot Next <span className="muted">{version}</span>
            </span>
          </div>
        </Modal>
      )}
      {menu && <PopupMenu {...menu} onClose={closeMenu} />}
      <Tooltip />
      {dialog?.type === "link" && (
        <Modal
          title={dialog.current ? "Redigera länk" : "Lägg till länk"}
          onClose={() => setDialog(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const apply = dialog.apply;
              setDialog(null);
              requestAnimationFrame(() => apply(linkUrl));
            }}
          >
            <label className="field-label" htmlFor="link-url">
              Adress
            </label>
            <input
              id="link-url"
              className="text-input"
              type="url"
              autoFocus
              maxLength={2000}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://exempel.se"
            />
            <div className="modal-actions">
              {dialog.current && (
                <button
                  type="button"
                  className="text-button danger-text"
                  onClick={() => {
                    const apply = dialog.apply;
                    setDialog(null);
                    requestAnimationFrame(() => apply(""));
                  }}
                >
                  Ta bort länk
                </button>
              )}
              <button type="button" className="secondary-button" onClick={() => setDialog(null)}>
                Avbryt
              </button>
              <button className="primary-button" disabled={!linkUrl.trim()}>
                Spara
              </button>
            </div>
          </form>
        </Modal>
      )}
      {dialog?.type === "shortcuts" && (
        <Modal title="Lite mindre klickande" wide onClose={() => setDialog(null)}>
          <div className="shortcuts">
            {shortcutGroups.map(([title, rows]) => (
              <section key={title}>
                <h3>{title}</h3>
                {rows.map(([label, ...combos]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <span className="shortcut-keys">
                      {combos.map((combo) => (
                        <span key={combo}>
                          {combo.split(" ").map((key) => (
                            <kbd key={key}>{key}</kbd>
                          ))}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <p className="modal-description">
            På Mac använder du ⌘ i stället för Ctrl. Du kan också skriva - , 1. , [] eller # i
            början av en rad för lista, numrerad lista, checklista eller rubrik. Högerklicka för
            fler val.
          </p>
        </Modal>
      )}
    </div>
  );
}
