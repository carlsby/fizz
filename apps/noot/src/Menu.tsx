import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronRight,
  ClipboardPaste as PasteIcon,
  Copy as CopyIcon,
  Scissors as ScissorsIcon,
  TextSelect as SelectIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Notify } from "./types";
import { t } from "./i18n";

// Shared menu for dropdowns and right-click.

/** A menu entry that does something: runs onSelect, or opens a submenu with items. */
export interface MenuAction {
  type?: undefined;
  label: string;
  icon?: LucideIcon;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Set (true or false) for a choice among several, shown with a check mark. */
  checked?: boolean;
  shortcut?: string;
  items?: MenuItem[];
  /** Indents the label, for folders in a folder tree. */
  depth?: number;
}

export type MenuItem = MenuAction | { type: "separator" } | { type: "label"; label: string };

export interface MenuProps {
  /** Where a right-click menu opens. */
  x?: number;
  y?: number;
  /** The button a dropdown or submenu opens from. */
  anchor?: DOMRect | undefined;
  align?: "start" | "end";
  items: MenuItem[];
  /** backOnly closes just this submenu and goes back to its parent. */
  onClose: (backOnly?: boolean) => void;
  label?: string;
  sub?: boolean;
}

const actionable = (item: MenuItem | undefined): item is MenuAction =>
  !!item && !item.type && !item.disabled && !!(item.onSelect || item.items);

export function Menu({
  x = 0,
  y = 0,
  anchor,
  align = "start",
  items,
  onClose,
  label,
  sub = false,
}: MenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  // A dropdown opens with the current choice highlighted.
  const [active, setActive] = useState(() =>
    anchor && !sub ? items.findIndex((item) => !item.type && item.checked) : -1,
  );
  const [openSub, setOpenSub] = useState<number | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const returnFocus = useRef(sub ? null : (document.activeElement as HTMLElement | null));
  /** The item at index, unless it is a separator or a label. */
  const actionAt = (index: number | null) => {
    const item = index == null ? undefined : items[index];
    return item && !item.type ? item : undefined;
  };
  const openItem = actionAt(openSub);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Use the top layer so the menu also shows above open dialogs.
    if (!sub && el.showPopover && !el.matches(":popover-open")) el.showPopover();
    const checked = el.querySelector<HTMLElement>('[aria-checked="true"]');
    if (anchor && checked) el.scrollTop = checked.offsetTop - el.clientHeight / 2;
    const { width, height } = el.getBoundingClientRect();
    const vw = innerWidth,
      vh = innerHeight,
      m = 6;
    let left: number, top: number;
    if (anchor) {
      if (sub) {
        left = anchor.right - 2;
        if (left + width > vw - m) left = anchor.left - width + 2;
        top = anchor.top - 6;
      } else {
        left = align === "end" ? anchor.right - width : anchor.left;
        top = anchor.bottom + 4;
        if (top + height > vh - m) top = anchor.top - height - 4;
      }
    } else {
      left = x;
      top = y;
      if (left + width > vw - m) left = x - width;
      if (top + height > vh - m) top = y - height;
    }
    setPos({
      left: Math.max(m, Math.min(left, vw - width - m)),
      top: Math.max(m, Math.min(top, vh - height - m)),
    });
  }, [x, y, anchor, align, sub]);

  useEffect(() => {
    if (sub) return;
    ref.current?.focus({ preventScroll: true });
    // The button that opened the menu closes it itself on click.
    // The target may be the document, which has no closest().
    const outside = (e: Event) => {
      const target = e.target as Element;
      if (!target.closest?.('.context-menu, [aria-haspopup][aria-expanded="true"]')) onClose();
    };
    const close = () => onClose();
    const scrolled = (e: Event) => {
      if (!(e.target as Element).closest?.(".context-menu")) onClose();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", scrolled, true);
    const menuEl = ref.current;
    const previous = returnFocus.current;
    return () => {
      // Give focus back unless something else has taken it (a dialog, for example).
      const active = document.activeElement;
      if (
        previous?.isConnected &&
        (!active || active === document.body || menuEl?.contains(active))
      )
        previous.focus({ preventScroll: true });
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", scrolled, true);
    };
  }, [onClose, sub]);

  useEffect(() => {
    if (active >= 0) itemRefs.current[active]?.focus({ preventScroll: true });
  }, [active]);

  const choose = (item: MenuItem | undefined, index: number) => {
    if (!actionable(item)) return;
    if (item.items) {
      setActive(index);
      setOpenSub(index);
      return;
    }
    onClose();
    item.onSelect?.();
  };

  const move = (dir: number) => {
    const n = items.length;
    let i = active;
    for (let step = 0; step < n; step++) {
      i = (i + dir + n) % n;
      if (actionable(items[i])) return setActive(i);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (openSub != null && e.key !== "Escape") return;
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Home") {
      setActive(-1);
      requestAnimationFrame(() => move(1));
    } else if (e.key === "ArrowRight" && actionAt(active)?.items) setOpenSub(active);
    else if (e.key === "ArrowLeft" && sub) onClose(true);
    else if (e.key === "Enter" || e.key === " ") choose(items[active], active);
    else if (e.key === "Escape") onClose(sub);
    else if (e.key === "Tab") onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const menu = (
    <div
      ref={ref}
      className={`context-menu ${anchor ? "dropdown" : ""}`}
      popover={sub ? undefined : "manual"}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={pos}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) => {
        if (item.type === "separator")
          return <div key={i} className="menu-separator" role="separator" />;
        if (item.type === "label")
          return (
            <div key={i} className="menu-label">
              {item.label}
            </div>
          );
        const Icon = item.icon;
        const radio = item.checked !== undefined;
        return (
          <button
            key={i}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            type="button"
            role={radio ? "menuitemradio" : "menuitem"}
            aria-checked={radio ? !!item.checked : undefined}
            aria-haspopup={item.items ? "menu" : undefined}
            aria-expanded={item.items ? openSub === i : undefined}
            disabled={item.disabled}
            tabIndex={-1}
            className={`menu-item ${item.danger ? "danger" : ""} ${active === i ? "active" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => {
              setActive(i);
              setOpenSub(item.items && !item.disabled ? i : null);
            }}
            onClick={() => choose(item, i)}
          >
            <span className="menu-icon">
              {radio
                ? item.checked && <Check size={14} />
                : Icon && <Icon size={15} strokeWidth={1.7} />}
            </span>
            <span className="menu-text" style={{ paddingLeft: (item.depth || 0) * 14 }}>
              {item.label}
            </span>
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
            {item.items && <ChevronRight size={14} className="menu-chevron" />}
          </button>
        );
      })}
      {openSub != null && openItem?.items && (
        <Menu
          sub
          anchor={itemRefs.current[openSub]?.getBoundingClientRect()}
          items={openItem.items}
          label={openItem.label}
          onClose={(backOnly) => {
            setOpenSub(null);
            if (backOnly) itemRefs.current[openSub]?.focus();
            else onClose();
          }}
        />
      )}
    </div>
  );
  // An open modal dialog makes the rest of the page inert, so the menu goes inside it.
  const host = document.querySelector("dialog[open]") || document.body;
  return sub ? menu : createPortal(menu, host);
}

// Cut, copy and paste for plain text fields.
export function textFieldItems(
  el: HTMLInputElement | HTMLTextAreaElement,
  notify?: Notify,
): MenuItem[] {
  const start = el.selectionStart,
    end = el.selectionEnd;
  const hasSelection = start !== end;
  const restore = () => {
    el.focus();
    el.setSelectionRange(start, end);
  };
  const readOnly = el.readOnly || el.disabled;
  return [
    {
      label: t("Cut"),
      icon: ScissorsIcon,
      shortcut: "Ctrl X",
      disabled: !hasSelection || readOnly,
      onSelect: () => {
        restore();
        document.execCommand("cut");
      },
    },
    {
      label: t("Copy"),
      icon: CopyIcon,
      shortcut: "Ctrl C",
      disabled: !hasSelection,
      onSelect: () => {
        restore();
        document.execCommand("copy");
      },
    },
    {
      label: t("Paste"),
      icon: PasteIcon,
      shortcut: "Ctrl V",
      disabled: readOnly,
      onSelect: () => pasteText(restore, notify),
    },
    { type: "separator" },
    {
      label: t("Select all"),
      icon: SelectIcon,
      shortcut: "Ctrl A",
      onSelect: () => {
        el.focus();
        el.select();
      },
    },
  ];
}

export async function pasteText(restore: () => void, notify?: Notify) {
  try {
    const text = await navigator.clipboard.readText();
    restore();
    document.execCommand("insertText", false, text);
  } catch {
    restore();
    notify?.(t("Press Ctrl+V to paste."), "info");
  }
}

export { PasteIcon, CopyIcon, ScissorsIcon, SelectIcon };
