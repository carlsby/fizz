import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bold,
  CheckSquare,
  ExternalLink,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Pilcrow,
  List,
  ListOrdered,
  RemoveFormatting,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
} from "lucide-react";
import {
  htmlToMarkdown,
  inlineImage,
  remarkUnderline,
  prepareEditorDom,
  safeHref,
  sanitizeHtml,
} from "./richtext";
import { CopyIcon, PasteIcon, ScissorsIcon, SelectIcon } from "./Menu";

// Security:
// - Stored content is Markdown, rendered by react-markdown, which never
//   interprets raw HTML. Links are filtered by urlTransform.
// - Pasted and dropped HTML is rebuilt from an allowlist (sanitizeHtml).
// - Only http, https and mailto links are allowed. They are opened by Rust,
//   which checks the scheme again. The webview never navigates on its own.
// - Images are only allowed as embedded base64 and have a size limit.
const MAX_IMAGE = 1_500_000;
const MAX_NOTE = 2_000_000;
const urlTransform = (url, key) =>
  key === "src" && inlineImage.test(url) ? url : defaultUrlTransform(url);
// External images are never loaded (the CSP blocks them too). They show up as a
// placeholder that keeps the address, so editing the note does not lose it.
const markdownComponents = {
  img: ({ src, alt }) =>
    src && inlineImage.test(src) ? (
      <img src={src} alt={alt || ""} />
    ) : (
      <span
        className="external-image"
        contentEditable={false}
        data-src={src && /^https?:/i.test(src) ? src : undefined}
        data-alt={alt || undefined}
      >
        [Bild: {alt || "utan beskrivning"}]
      </span>
    ),
};

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function normalizeUrl(input) {
  const url = input.trim();
  if (!url) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return safeHref(url) ? url : null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url)) return `mailto:${url}`;
  if (/^[^\s/]+\.[^\s]+$/.test(url)) return `https://${url}`;
  return null;
}

export default function RichEditor({
  value,
  readOnly,
  onChange,
  openMenu,
  notify,
  requestLink,
  openLink,
  handle,
}) {
  const ref = useRef(null);
  const sourceRef = useRef(null);
  const emitted = useRef(value);
  const savedRange = useRef(null);
  const enterInTask = useRef(false);
  const plainPaste = useRef(false);
  const internalDrag = useRef(false);
  // Own undo history. Lists, checkboxes and shortcuts change the DOM directly
  // and therefore never end up in the browser's history.
  const history = useRef({ stack: [], index: -1, time: 0, kind: "" });
  const beforeSel = useRef(null);
  const [source, setSource] = useState(value);
  const [state, setState] = useState({});

  const rendered = useMemo(
    () => (
      <Markdown
        remarkPlugins={[remarkGfm, remarkUnderline]}
        urlTransform={urlTransform}
        components={markdownComponents}
      >
        {source}
      </Markdown>
    ),
    [source],
  );

  const markEmpty = () => {
    const el = ref.current;
    const empty = !el.textContent.trim() && !el.querySelector("img,hr,table,li");
    el.toggleAttribute("data-empty", empty);
  };

  useLayoutEffect(() => {
    const copy = sourceRef.current.cloneNode(true);
    prepareEditorDom(copy);
    ref.current.innerHTML = copy.innerHTML.trim() || "<p><br></p>";
    markEmpty();
    history.current = {
      stack: [{ html: ref.current.innerHTML, sel: null, before: null }],
      index: 0,
      time: 0,
      kind: "",
    };
  }, [source]);

  // Only replace the content when it changed from the outside, never while typing.
  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value;
      setSource(value);
    }
  }, [value]);

  useEffect(() => {
    document.execCommand("defaultParagraphSeparator", false, "p");
  }, []);

  const caretNode = () => {
    const sel = getSelection();
    if (!sel.rangeCount) return null;
    let node = sel.getRangeAt(0).startContainer;
    if (node.nodeType === 3) node = node.parentNode;
    return ref.current?.contains(node) ? node : null;
  };
  const closest = (selector) => caretNode()?.closest(selector) || null;

  const normalize = () => {
    const el = ref.current;
    for (const li of el.querySelectorAll("li")) {
      const inChecklist = li.parentNode.matches("ul.checklist");
      if (inChecklist && !li.hasAttribute("data-checked")) li.setAttribute("data-checked", "false");
      if (!inChecklist && li.hasAttribute("data-checked")) li.removeAttribute("data-checked");
    }
    for (const node of el.querySelectorAll("[data-checked]:not(li)"))
      node.removeAttribute("data-checked");
    for (const ul of el.querySelectorAll("ul.checklist")) if (!ul.children.length) ul.remove();
  };

  const pathOf = (node) => {
    const path = [];
    while (node && node !== ref.current) {
      if (!node.parentNode) return null;
      path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
      node = node.parentNode;
    }
    return node ? path : null;
  };
  const nodeAt = (path) => {
    let node = ref.current;
    for (const i of path || []) node = node?.childNodes[i];
    return node;
  };
  const saveSel = () => {
    const sel = getSelection();
    if (!sel.rangeCount || !ref.current) return null;
    const r = sel.getRangeAt(0);
    const start = pathOf(r.startContainer),
      end = pathOf(r.endContainer);
    return start && end ? { start, so: r.startOffset, end, eo: r.endOffset } : null;
  };
  const loadSel = (saved) => {
    const sel = getSelection();
    const r = document.createRange();
    const a = saved && nodeAt(saved.start),
      b = saved && nodeAt(saved.end);
    try {
      if (!a || !b) throw 0;
      r.setStart(a, Math.min(saved.so, len(a)));
      r.setEnd(b, Math.min(saved.eo, len(b)));
    } catch {
      r.selectNodeContents(ref.current);
      r.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(r);
  };
  const markBefore = () => {
    if (!beforeSel.current) beforeSel.current = saveSel();
  };
  const record = (kind) => {
    const h = history.current;
    const html = ref.current.innerHTML;
    const sel = saveSel();
    const before = beforeSel.current;
    beforeSel.current = null;
    if (h.stack[h.index]?.html === html) return;
    const now = Date.now();
    const group =
      kind &&
      kind === h.kind &&
      now - h.time < 1000 &&
      h.index === h.stack.length - 1 &&
      h.index > 0;
    h.stack.length = h.index + 1;
    if (group) h.stack[h.index] = { ...h.stack[h.index], html, sel };
    else {
      h.stack.push({ html, sel, before });
      if (h.stack.length > 300) h.stack.shift();
      h.index = h.stack.length - 1;
    }
    h.time = now;
    h.kind = kind;
  };
  const travel = (step) => {
    const h = history.current;
    const target = h.index + step;
    if (readOnly || target < 0 || target >= h.stack.length) return;
    const from = h.stack[h.index];
    h.index = target;
    h.kind = "";
    const entry = h.stack[target];
    ref.current.innerHTML = entry.html;
    ref.current.focus({ preventScroll: true });
    loadSel(step < 0 ? from.before || entry.sel : entry.sel);
    emit(false);
    updateState();
  };
  const undo = () => travel(-1);
  const redo = () => travel(1);

  useEffect(() => {
    const el = ref.current;
    const onBeforeInput = (e) => {
      if (e.inputType === "historyUndo" || e.inputType === "historyRedo") {
        e.preventDefault();
        travel(e.inputType === "historyUndo" ? -1 : 1);
      } else markBefore();
    };
    el.addEventListener("beforeinput", onBeforeInput);
    return () => el.removeEventListener("beforeinput", onBeforeInput);
  });

  const emit = useCallback(
    (kind = "") => {
      if (!ref.current) return;
      normalize();
      markEmpty();
      if (kind !== false) record(kind);
      const md = htmlToMarkdown(ref.current.innerHTML);
      if (md === emitted.current) return;
      if (new TextEncoder().encode(md).length > MAX_NOTE) {
        notify(
          "Anteckningen är för stor för att sparas. Ta bort en bild eller lite text.",
          "error",
        );
        return;
      }
      emitted.current = md;
      onChange(md);
    },
    [onChange, notify],
  );

  const updateState = useCallback(() => {
    if (!caretNode()) return;
    const block = document.queryCommandValue("formatBlock").toLowerCase();
    const li = closest("li");
    const next = {
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      strike: document.queryCommandState("strikeThrough"),
      heading: block === "h2" || block === "h1" || block === "h3",
      check: !!li?.parentNode.matches("ul.checklist"),
      ul: !!li && li.parentNode.matches("ul:not(.checklist)"),
      ol: !!li && li.parentNode.nodeName === "OL",
      link: !!closest("a"),
    };
    setState((prev) => (Object.keys(next).some((k) => prev[k] !== next[k]) ? next : prev));
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", updateState);
    return () => document.removeEventListener("selectionchange", updateState);
  }, [updateState]);

  const saveRange = () => {
    const sel = getSelection();
    savedRange.current =
      sel.rangeCount && ref.current.contains(sel.getRangeAt(0).commonAncestorContainer)
        ? sel.getRangeAt(0).cloneRange()
        : null;
  };
  const restore = () => {
    ref.current.focus({ preventScroll: true });
    if (savedRange.current) {
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
  };

  const exec = (command, arg) => {
    if (readOnly) return;
    if (document.activeElement !== ref.current) restore();
    markBefore();
    document.execCommand(command, false, arg);
    emit();
    updateState();
  };

  const toggleHeading = () => {
    const block = document.queryCommandValue("formatBlock").toLowerCase();
    exec("formatBlock", /^h[1-3]$/.test(block) ? "<p>" : "<h2>");
  };

  // Applying the same level again turns the block back into body text.
  const setBlock = (tag) => {
    const block = document.queryCommandValue("formatBlock").toLowerCase();
    exec("formatBlock", block === tag ? "<p>" : `<${tag}>`);
  };

  const toggleTask = (li) => {
    if (readOnly || !li) return;
    markBefore();
    li.setAttribute("data-checked", li.getAttribute("data-checked") === "true" ? "false" : "true");
    emit();
  };

  // Lists are built here instead of with execCommand, because Chrome otherwise
  // merges a new list with an adjacent list of another kind.
  const len = (node) => (node.nodeType === 3 ? node.textContent.length : node.childNodes.length);
  const makeList = (kind) => {
    if (readOnly) return;
    if (document.activeElement !== ref.current) restore();
    markBefore();
    const sel = getSelection();
    if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const keep = [range.startContainer, range.startOffset, range.endContainer, range.endOffset];
    const put = () => {
      const r = document.createRange();
      r.setStart(keep[0], Math.min(keep[1], len(keep[0])));
      r.setEnd(keep[2], Math.min(keep[3], len(keep[2])));
      sel.removeAllRanges();
      sel.addRange(r);
    };
    const tag = kind === "ol" ? "OL" : "UL";
    const style = (list) => {
      if (kind === "check") list.className = "checklist";
      else list.removeAttribute("class");
    };
    const li = closest("li");
    if (li) {
      const list = li.parentNode;
      const same = list.nodeName === tag && list.matches(".checklist") === (kind === "check");
      if (same) return exec(tag === "OL" ? "insertOrderedList" : "insertUnorderedList");
      let target = list;
      if (list.nodeName !== tag) {
        target = document.createElement(tag);
        target.append(...list.childNodes);
        list.replaceWith(target);
        if (keep[0] === list) keep[0] = target;
        if (keep[2] === list) keep[2] = target;
      }
      style(target);
      put();
    } else {
      const block = closest("p, h1, h2, h3, h4, blockquote, div:not(.rich-editor)");
      const endNode =
        range.endContainer.nodeType === 3 ? range.endContainer.parentNode : range.endContainer;
      if (!block || !block.contains(endNode)) {
        document.execCommand(tag === "OL" ? "insertOrderedList" : "insertUnorderedList");
        const list = closest(tag.toLowerCase());
        if (list) style(list);
      } else {
        const list = document.createElement(tag);
        style(list);
        const item = document.createElement("li");
        item.append(...block.childNodes);
        if (!item.childNodes.length) item.append(document.createElement("br"));
        list.append(item);
        block.replaceWith(list);
        if (keep[0] === block) keep[0] = item;
        if (keep[2] === block) keep[2] = item;
        put();
      }
    }
    emit();
    updateState();
  };
  const toggleBullets = () => makeList("ul");
  const toggleNumbers = () => makeList("ol");
  const toggleChecklist = () => makeList("check");

  const editLink = () => {
    if (readOnly) return;
    saveRange();
    const anchor = closest("a");
    requestLink(anchor?.getAttribute("href") || "", (input) => {
      restore();
      if (anchor) {
        const range = document.createRange();
        range.selectNodeContents(anchor);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }
      if (!input) return anchor && exec("unlink");
      const url = normalizeUrl(input);
      if (!url) return notify("Länken måste börja med http, https eller mailto.", "error");
      if (getSelection().isCollapsed)
        exec("insertHTML", `<a href="${escapeHtml(url)}">${escapeHtml(input.trim())}</a>`);
      else exec("createLink", url);
    });
  };

  const removeLink = () => {
    const anchor = closest("a");
    if (!anchor) return;
    const range = document.createRange();
    range.selectNodeContents(anchor);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    exec("unlink");
  };

  const insertImage = (file) => {
    if (file.size > MAX_IMAGE) return notify("Bilden får vara högst 1,5 MB.", "error");
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      if (!inlineImage.test(src)) return notify("Bildformatet stöds inte.", "error");
      exec("insertHTML", `<img src="${src}" alt="" draggable="false">`);
    };
    reader.readAsDataURL(file);
  };

  const insertTransfer = (data) => {
    const file = [...(data.files || [])].find((f) => f.type.startsWith("image/"));
    if (file) return insertImage(file);
    const html = data.getData("text/html");
    const text = data.getData("text/plain");
    if (html && !plainPaste.current) {
      const clean = sanitizeHtml(html);
      if (clean.trim()) return exec("insertHTML", clean);
    }
    if (text) exec("insertText", text);
  };

  const pasteFromClipboard = async (plain) => {
    try {
      if (!plain && navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const image = item.types.find((t) => t.startsWith("image/"));
          if (image) {
            restore();
            return insertImage(await item.getType(image));
          }
          if (item.types.includes("text/html")) {
            const html = await (await item.getType("text/html")).text();
            restore();
            return exec("insertHTML", sanitizeHtml(html));
          }
        }
      }
      const text = await navigator.clipboard.readText();
      restore();
      exec("insertText", text);
    } catch {
      restore();
      notify(
        plain ? "Tryck Ctrl+Shift+V för att klistra in." : "Tryck Ctrl+V för att klistra in.",
        "info",
      );
    }
  };

  // Markdown shortcuts: "- ", "1. ", "[] " and "# " at the start of a line.
  const autoFormat = () => {
    const sel = getSelection();
    if (!sel.isCollapsed) return false;
    const block = closest("p, div:not(.rich-editor)");
    if (!block || block.closest("li")) return false;
    const text = block.textContent.replace(/\u00a0/g, " ");
    const patterns = [
      [/^[-*] $/, () => toggleBullets()],
      [/^1[.)] $/, () => toggleNumbers()],
      [/^\[ ?\] $/, () => toggleChecklist()],
      [/^#{1,3} $/, () => document.execCommand("formatBlock", false, "<h2>")],
    ];
    const match = patterns.find(([re]) => re.test(text));
    if (!match) return false;
    const range = document.createRange();
    range.selectNodeContents(block);
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand("delete");
    match[1]();
    return true;
  };

  const onInput = (e) => {
    if (enterInTask.current) {
      enterInTask.current = false;
      const li = closest("li");
      if (li?.parentNode.matches("ul.checklist")) li.setAttribute("data-checked", "false");
    }
    const type = e.nativeEvent.inputType || "";
    let kind = "";
    if (type === "insertText" && e.nativeEvent.data && !/\s/.test(e.nativeEvent.data))
      kind = "type";
    else if (type.startsWith("delete") && type !== "deleteByCut") kind = "delete";
    if (e.nativeEvent.data === " " && autoFormat()) kind = "";
    emit(kind);
  };

  const onKeyDown = (e) => {
    // Windows reports AltGr as Ctrl+Alt, and it should keep typing characters.
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
    // Digits are read by physical key, since Shift+7 types "/" on Swedish keyboards.
    const blockKeys = {
      Digit0: () => exec("formatBlock", "<p>"),
      Digit1: () => setBlock("h1"),
      Digit2: () => setBlock("h2"),
      Digit3: () => setBlock("h3"),
    };
    const listKeys = { Digit7: toggleNumbers, Digit8: toggleBullets, Digit9: toggleChecklist };
    const byDigit = mod && (e.shiftKey ? listKeys : blockKeys)[e.code];
    if (byDigit) {
      e.preventDefault();
      byDigit();
      return;
    }
    if (mod && !e.shiftKey && e.code === "Space") {
      e.preventDefault();
      exec("removeFormat");
      return;
    }
    if (mod && e.key === "Enter") {
      const task = closest("li[data-checked]");
      if (task) {
        e.preventDefault();
        toggleTask(task);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && closest("ul.checklist > li"))
      enterInTask.current = true;
    if (e.key === "Tab" && closest("li")) {
      e.preventDefault();
      exec(e.shiftKey ? "outdent" : "indent");
    } else if (mod && e.shiftKey && e.key.toLowerCase() === "x") {
      e.preventDefault();
      exec("strikeThrough");
    } else if (mod && e.shiftKey && e.key.toLowerCase() === "v") {
      plainPaste.current = true;
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
    } else if (
      mod &&
      (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))
    ) {
      e.preventDefault();
      redo();
    } else if (mod && e.key.toLowerCase() === "u") {
      e.preventDefault();
      exec("underline");
    } else if (mod && e.key.toLowerCase() === "l") {
      e.preventDefault();
      editLink();
    }
  };

  const onMouseDown = (e) => {
    const li = e.target.closest?.("li[data-checked]");
    if (!li || !ref.current.contains(li)) return;
    const box = li.getBoundingClientRect();
    if (e.clientX - box.left > 26 || e.clientY - box.top > 28) return;
    e.preventDefault();
    toggleTask(li);
  };

  const onClick = (e) => {
    const anchor = e.target.closest?.("a");
    if (!anchor) return;
    e.preventDefault();
    const href = anchor.getAttribute("href");
    if ((e.ctrlKey || e.metaKey || readOnly) && safeHref(href)) openLink(href);
  };

  const onContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Like native apps: right-clicking outside the selection moves the caret there,
    // right-clicking on the selection keeps it.
    const point = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const sel = getSelection();
    const current = sel.rangeCount ? sel.getRangeAt(0) : null;
    const onSelection =
      current &&
      !current.collapsed &&
      caretNode() &&
      point &&
      current.isPointInRange(point.startContainer, point.startOffset);
    if (point && !onSelection && ref.current.contains(point.startContainer)) {
      if (!readOnly) ref.current.focus({ preventScroll: true });
      sel.removeAllRanges();
      sel.addRange(point);
    }
    saveRange();
    const hasSelection = !getSelection().isCollapsed;
    const anchor = e.target.closest?.("a") || closest("a");
    const run = (fn) => () => {
      restore();
      fn();
    };
    const items = [];
    if (anchor) {
      const href = anchor.getAttribute("href");
      items.push(
        {
          label: "Öppna länk",
          icon: ExternalLink,
          disabled: !safeHref(href),
          onSelect: () => openLink(href),
        },
        {
          label: "Kopiera länk",
          icon: CopyIcon,
          onSelect: () => navigator.clipboard.writeText(href || "").catch(() => {}),
        },
        { label: "Redigera länk…", icon: Link2, disabled: readOnly, onSelect: run(editLink) },
        { label: "Ta bort länk", icon: Unlink, disabled: readOnly, onSelect: run(removeLink) },
        { type: "separator" },
      );
    }
    const h = history.current;
    if (!readOnly)
      items.push(
        { label: "Ångra", icon: Undo2, shortcut: "Ctrl Z", disabled: h.index <= 0, onSelect: undo },
        {
          label: "Gör om",
          icon: Redo2,
          shortcut: "Ctrl Y",
          disabled: h.index >= h.stack.length - 1,
          onSelect: redo,
        },
        { type: "separator" },
      );
    items.push(
      {
        label: "Klipp ut",
        icon: ScissorsIcon,
        shortcut: "Ctrl X",
        disabled: readOnly || !hasSelection,
        onSelect: run(() => {
          document.execCommand("cut");
          emit();
        }),
      },
      {
        label: "Kopiera",
        icon: CopyIcon,
        shortcut: "Ctrl C",
        disabled: !hasSelection,
        onSelect: run(() => document.execCommand("copy")),
      },
      {
        label: "Klistra in",
        icon: PasteIcon,
        shortcut: "Ctrl V",
        disabled: readOnly,
        onSelect: () => pasteFromClipboard(false),
      },
      {
        label: "Klistra in som text",
        shortcut: "Ctrl Shift V",
        disabled: readOnly,
        onSelect: () => pasteFromClipboard(true),
      },
    );
    if (!readOnly) {
      items.push(
        { type: "separator" },
        {
          label: "Format",
          icon: Bold,
          items: [
            { label: "Fetstil", icon: Bold, shortcut: "Ctrl B", onSelect: run(() => exec("bold")) },
            {
              label: "Kursiv",
              icon: Italic,
              shortcut: "Ctrl I",
              onSelect: run(() => exec("italic")),
            },
            {
              label: "Understruken",
              icon: Underline,
              shortcut: "Ctrl U",
              onSelect: run(() => exec("underline")),
            },
            {
              label: "Genomstruken",
              icon: Strikethrough,
              shortcut: "Ctrl Shift X",
              onSelect: run(() => exec("strikeThrough")),
            },
            { type: "separator" },
            {
              label: "Rensa formatering",
              icon: RemoveFormatting,
              shortcut: "Ctrl Mellanslag",
              onSelect: run(() => exec("removeFormat")),
            },
          ],
        },
        {
          label: "Stycke",
          icon: Heading2,
          items: [
            {
              label: "Brödtext",
              icon: Pilcrow,
              shortcut: "Ctrl 0",
              onSelect: run(() => exec("formatBlock", "<p>")),
            },
            {
              label: "Rubrik 1",
              icon: Heading1,
              shortcut: "Ctrl 1",
              onSelect: run(() => setBlock("h1")),
            },
            {
              label: "Rubrik 2",
              icon: Heading2,
              shortcut: "Ctrl 2",
              onSelect: run(() => setBlock("h2")),
            },
            {
              label: "Rubrik 3",
              icon: Heading3,
              shortcut: "Ctrl 3",
              onSelect: run(() => setBlock("h3")),
            },
            { type: "separator" },
            {
              label: "Punktlista",
              icon: List,
              shortcut: "Ctrl Shift 8",
              checked: !!state.ul,
              onSelect: run(toggleBullets),
            },
            {
              label: "Numrerad lista",
              icon: ListOrdered,
              shortcut: "Ctrl Shift 7",
              checked: !!state.ol,
              onSelect: run(toggleNumbers),
            },
            {
              label: "Checklista",
              icon: CheckSquare,
              shortcut: "Ctrl Shift 9",
              checked: !!state.check,
              onSelect: run(toggleChecklist),
            },
          ],
        },
      );
      if (!anchor)
        items.push({
          label: "Lägg till länk…",
          icon: Link2,
          shortcut: "Ctrl L",
          onSelect: run(editLink),
        });
    }
    items.push(
      { type: "separator" },
      {
        label: "Markera allt",
        icon: SelectIcon,
        shortcut: "Ctrl A",
        onSelect: () => {
          ref.current.focus();
          const range = document.createRange();
          range.selectNodeContents(ref.current);
          getSelection().removeAllRanges();
          getSelection().addRange(range);
        },
      },
    );
    openMenu({ x: e.clientX, y: e.clientY, items, label: "Redigering" });
  };

  if (handle)
    handle.current = {
      focus: () => {
        ref.current?.focus();
        const range = document.createRange();
        range.selectNodeContents(ref.current);
        range.collapse(false);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      },
    };

  const tool = (icon, label, keys, active, onClick) => ({ icon, label, keys, active, onClick });
  const tools = [
    tool(Heading2, "Rubrik", "Ctrl 2", state.heading, toggleHeading),
    null,
    tool(Bold, "Fetstil", "Ctrl B", state.bold, () => exec("bold")),
    tool(Italic, "Kursiv", "Ctrl I", state.italic, () => exec("italic")),
    tool(Underline, "Understruken", "Ctrl U", state.underline, () => exec("underline")),
    tool(Strikethrough, "Genomstruken", "Ctrl Shift X", state.strike, () => exec("strikeThrough")),
    tool(RemoveFormatting, "Rensa formatering", "Ctrl Mellanslag", undefined, () =>
      exec("removeFormat"),
    ),
    null,
    tool(List, "Punktlista", "Ctrl Shift 8", state.ul, toggleBullets),
    tool(ListOrdered, "Numrerad lista", "Ctrl Shift 7", state.ol, toggleNumbers),
    tool(CheckSquare, "Checklista", "Ctrl Shift 9", state.check, toggleChecklist),
    null,
    tool(Link2, "Länk", "Ctrl L", state.link, editLink),
  ];

  return (
    <>
      <div className="editor-toolbar">
        <div className="format-buttons" role="toolbar" aria-label="Formatering">
          {tools.map((t, i) =>
            t ? (
              <button
                key={i}
                type="button"
                className={`icon-button ${t.active ? "active" : ""}`}
                data-tip={t.label}
                data-keys={t.keys}
                aria-label={t.label}
                aria-pressed={t.active === undefined ? undefined : !!t.active}
                disabled={readOnly}
                onMouseDown={(e) => e.preventDefault()}
                onClick={t.onClick}
              >
                <t.icon size={17} strokeWidth={1.7} />
              </button>
            ) : (
              <span key={i} className="toolbar-divider" />
            ),
          )}
        </div>
      </div>
      <div hidden ref={sourceRef}>
        {rendered}
      </div>
      <div
        ref={ref}
        className="markdown rich-editor"
        contentEditable={!readOnly}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Anteckningens innehåll"
        aria-readonly={readOnly}
        data-placeholder="Skriv här…"
        spellCheck
        onInput={onInput}
        onKeyDown={onKeyDown}
        onKeyUp={() => (plainPaste.current = false)}
        onMouseDown={onMouseDown}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onBlur={() => emit()}
        onPaste={(e) => {
          e.preventDefault();
          if (!readOnly) insertTransfer(e.clipboardData);
          plainPaste.current = false;
        }}
        onDragStart={() => (internalDrag.current = true)}
        onDragEnd={() => (internalDrag.current = false)}
        onDrop={(e) => {
          if (internalDrag.current) {
            internalDrag.current = false;
            requestAnimationFrame(() => emit());
            return;
          }
          e.preventDefault();
          if (readOnly) return;
          const range = document.caretRangeFromPoint?.(e.clientX, e.clientY);
          if (range) {
            ref.current.focus();
            getSelection().removeAllRanges();
            getSelection().addRange(range);
          }
          insertTransfer(e.dataTransfer);
        }}
      />
    </>
  );
}
