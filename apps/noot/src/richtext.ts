import TurndownService from "turndown";

// Notes are stored as Markdown, which keeps search, export and backups simple.
// The editor displays and edits HTML.

export const inlineImage = /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml);base64,[a-z0-9+/=]+$/i;
export const safeHref = (href: string | null | undefined): href is string =>
  /^(https?:|mailto:)/i.test(href || "");

const turndown = new TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  emDelimiter: "*",
  strongDelimiter: "**",
  hr: "---",
});

// Text that looks like HTML must stay text and not become HTML in the Markdown.
// URLs are left alone, since something like "\_" would break the link.
const baseEscape = TurndownService.prototype.escape;
const URL_PART = /((?:https?:\/\/|www\.)[^\s<>]+)/i;
export function escapeMarkdown(text: string): string {
  return text
    .split(URL_PART)
    .map((part, i): string =>
      i % 2 ? part : baseEscape.call(turndown, part).replace(/</g, "\\<").replace(/>/g, "\\>"),
    )
    .join("");
}
turndown.escape = escapeMarkdown;

// Markdown has no underline. It is stored as <u>…</u>, the only HTML tag
// that rendering lets through (see remarkUnderline).
turndown.addRule("underline", {
  filter: ["u", "ins"],
  replacement: (content) => (content.trim() ? `<u>${content}</u>` : content),
});

turndown.addRule("strike", {
  // "strike" is an old tag that TypeScript's list of tag names no longer has.
  filter: ["s", "del", "strike" as keyof HTMLElementTagNameMap],
  replacement: (content) => (content.trim() ? `~~${content}~~` : content),
});

turndown.addRule("listItem", {
  filter: "li",
  replacement(content, node, options) {
    const parent = node.parentElement;
    let prefix = `${options.bulletListMarker} `;
    if (parent?.nodeName === "OL") {
      const start = Number(parent.getAttribute("start")) || 1;
      prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
    }
    // An empty item would otherwise become "- [ ]", which is read back as text.
    if (!content.trim() && !node.querySelector("img")) return "";
    // Indent continuation lines to the list marker, not to the checkbox.
    // Otherwise a nested list is parsed as plain text.
    const indent = " ".repeat(prefix.length);
    const checked = node.getAttribute("data-checked");
    if (checked != null) prefix += checked === "true" ? "[x] " : "[ ] ";
    content = content.replace(/^\n+/, "").replace(/\n+$/, "\n").replace(/\n/gm, `\n${indent}`);
    return prefix + content + (node.nextSibling && !/\n$/.test(content) ? "\n" : "");
  },
});

// Tables as GFM tables.
const cell = (content: string, node: TurndownService.Node) => {
  const index = Array.prototype.indexOf.call(node.parentElement?.children ?? [], node);
  const text = content.trim().replace(/\n+/g, " ").replace(/\|/g, "\\|");
  return `${index === 0 ? "| " : " "}${text || " "} |`;
};
turndown.addRule("tableCell", { filter: ["th", "td"], replacement: cell });
turndown.addRule("tableRow", {
  filter: "tr",
  replacement(content, node) {
    const table = node.closest("table");
    const first = table && table.querySelector("tr") === node;
    let separator = "";
    if (first) {
      const cols = node.children.length;
      separator = `\n|${" --- |".repeat(cols)}`;
    }
    return `\n${content}${separator}`;
  },
});
turndown.addRule("table", {
  filter: "table",
  replacement: (content) => `\n\n${content.replace(/\n+/g, "\n").trim()}\n\n`,
});
turndown.addRule("tableSection", {
  filter: ["thead", "tbody", "tfoot"],
  replacement: (content) => content,
});
turndown.addRule("image", {
  filter: (node) =>
    node.nodeName === "IMG" ||
    (node.nodeName === "SPAN" && node.classList.contains("external-image")),
  replacement(_, node) {
    const src = node.getAttribute(node.nodeName === "IMG" ? "src" : "data-src") || "";
    const alt = (node.getAttribute(node.nodeName === "IMG" ? "alt" : "data-alt") || "").replace(
      /[[\]]/g,
      "",
    );
    if (!src || /[\s()]/.test(src)) return "";
    return `![${alt}](${src})`;
  },
});
// Editor placeholders and empty lines must not turn into text.
turndown.addRule("placeholderBreak", {
  filter: (node) => node.nodeName === "BR" && node.parentNode?.childNodes.length === 1,
  replacement: () => "",
});

export function htmlToMarkdown(html: string | null | undefined): string {
  if (!html) return "";
  return turndown
    .turndown(html)
    .replace(/\u00a0/g, " ")
    .replace(/^[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// remark plugin: turns exactly <u> … </u> within one paragraph into underline.
// All other raw HTML is still ignored by react-markdown.
const OPEN_U = /^<u>$/i;
const CLOSE_U = /^<\/u>$/i;

/** The parts of a Markdown syntax tree (mdast) node that remarkUnderline looks at. */
interface MarkdownNode {
  type: string;
  value?: string;
  data?: { hName?: string };
  children?: MarkdownNode[];
}

export function remarkUnderline() {
  const walk = (node: MarkdownNode): void => {
    if (!Array.isArray(node.children)) return;
    node.children.forEach(walk);
    const kids = node.children;
    const out: MarkdownNode[] = [];
    for (let i = 0; i < kids.length; i++) {
      const kid = kids[i]!;
      if (kid.type === "html" && OPEN_U.test(kid.value ?? "")) {
        const close = kids.findIndex(
          (k, j) => j > i && k.type === "html" && CLOSE_U.test(k.value ?? ""),
        );
        if (close > i) {
          out.push({ type: "underline", data: { hName: "u" }, children: kids.slice(i + 1, close) });
          i = close;
          continue;
        }
      }
      out.push(kid);
    }
    node.children = out;
  };
  return (tree: MarkdownNode) => walk(tree);
}

// Makes react-markdown's output editable: checklists get data-checked
// instead of disabled checkboxes.
export function prepareEditorDom<T extends HTMLElement>(root: T): T {
  // Line breaks between blocks would show up as empty lines in the editor.
  // 4 is NodeFilter.SHOW_TEXT: the walkers visit text nodes only.
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  const blank: Text[] = [];
  while (walker.nextNode())
    if (/^\s*\n\s*$/.test(walker.currentNode.textContent ?? ""))
      blank.push(walker.currentNode as Text);
  for (const node of blank) if (!node.parentElement?.closest?.("pre")) node.remove();
  // Line breaks inside a paragraph become <br>, or they would be lost on save.
  const soft: Text[] = [];
  const texts = root.ownerDocument.createTreeWalker(root, 4);
  while (texts.nextNode())
    if (texts.currentNode.textContent?.includes("\n")) soft.push(texts.currentNode as Text);
  for (const node of soft) {
    if (node.parentElement?.closest?.("pre, code")) continue;
    const parts = (node.textContent ?? "").split("\n");
    const frag = root.ownerDocument.createDocumentFragment();
    parts.forEach((part, i) => {
      if (i) frag.appendChild(root.ownerDocument.createElement("br"));
      if (part) frag.appendChild(root.ownerDocument.createTextNode(part));
    });
    node.replaceWith(frag);
  }
  for (const ul of root.querySelectorAll("ul.contains-task-list")) {
    ul.className = "checklist";
  }
  for (const li of root.querySelectorAll("li.task-list-item")) {
    const box = li.querySelector<HTMLInputElement>('input[type="checkbox"]');
    li.removeAttribute("class");
    li.setAttribute("data-checked", box?.checked ? "true" : "false");
    box?.remove();
    // react-markdown leaves a space after the checkbox.
    const first = li.firstChild;
    if (first?.nodeType === 3) first.textContent = (first.textContent ?? "").replace(/^\s+/, "");
    const p = li.firstElementChild;
    if (p?.nodeName === "P" && p.firstChild?.nodeType === 3)
      p.firstChild.textContent = (p.firstChild.textContent ?? "").replace(/^\s+/, "");
  }
  for (const a of root.querySelectorAll("a")) {
    if (!safeHref(a.getAttribute("href"))) a.removeAttribute("href");
    a.removeAttribute("target");
    a.removeAttribute("rel");
  }
  for (const img of root.querySelectorAll("img")) img.setAttribute("draggable", "false");
  return root;
}

// Reduces pasted HTML to what the editor can store as Markdown.
const KEEP = new Set([
  "P",
  "BR",
  "B",
  "STRONG",
  "I",
  "EM",
  "U",
  "INS",
  "S",
  "DEL",
  "STRIKE",
  "A",
  "UL",
  "OL",
  "LI",
  "H1",
  "H2",
  "H3",
  "BLOCKQUOTE",
  "CODE",
  "PRE",
  "TABLE",
  "THEAD",
  "TBODY",
  "TR",
  "TH",
  "TD",
  "IMG",
  "HR",
]);
const RENAME: Record<string, string> = { H4: "H3", H5: "H3", H6: "H3", DIV: "P" };
const DROP = new Set([
  "SCRIPT",
  "STYLE",
  "TITLE",
  "META",
  "LINK",
  "HEAD",
  "TEMPLATE",
  "IFRAME",
  "OBJECT",
  "SVG",
]);

export function sanitizeHtml(html: string, doc: Document = document): string {
  const source = new DOMParser().parseFromString(html, "text/html").body;
  const out = doc.createElement("div");
  const walk = (node: Node, target: Node) => {
    for (const childNode of node.childNodes) {
      if (childNode.nodeType === 3) {
        target.appendChild(doc.createTextNode(childNode.textContent ?? ""));
        continue;
      }
      if (childNode.nodeType !== 1 || DROP.has(childNode.nodeName)) continue;
      // nodeType 1 is an element.
      const child = childNode as Element;
      const style = child.getAttribute("style") || "";
      let name = RENAME[child.nodeName] || child.nodeName;
      if (name === "SPAN" && /font-weight:\s*(bold|[6-9]00)/i.test(style)) name = "B";
      else if (name === "SPAN" && /font-style:\s*italic/i.test(style)) name = "I";
      else if (name === "SPAN" && /text-decoration[^;]*underline/i.test(style)) name = "U";
      if (!KEEP.has(name)) {
        walk(child, target);
        continue;
      }
      if (name === "IMG") {
        const src = child.getAttribute("src") || "";
        if (inlineImage.test(src)) {
          const img = doc.createElement("img");
          img.src = src;
          img.alt = child.getAttribute("alt") || "";
          target.appendChild(img);
        }
        continue;
      }
      const el = doc.createElement(name);
      if (name === "A") {
        const href = child.getAttribute("href") || "";
        if (safeHref(href)) el.setAttribute("href", href);
      }
      if (name === "LI" && child.hasAttribute("data-checked"))
        el.setAttribute(
          "data-checked",
          child.getAttribute("data-checked") === "true" ? "true" : "false",
        );
      if (name === "UL" && child.classList.contains("checklist")) el.className = "checklist";
      walk(child, el);
      target.appendChild(el);
    }
  };
  walk(source, out);
  return out.innerHTML;
}
