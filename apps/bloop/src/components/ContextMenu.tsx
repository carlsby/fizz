import { useEffect, useState, type ReactNode } from "react";
import { create } from "zustand";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: false;
}
export type MenuEntry = MenuItem | { separator: true };

const useMenu = create<{
  x: number;
  y: number;
  items: MenuEntry[] | null;
  open: (x: number, y: number, items: MenuEntry[]) => void;
  close: () => void;
}>((set) => ({
  x: 0,
  y: 0,
  items: null,
  open: (x, y, items) => set({ x, y, items }),
  close: () => set({ items: null }),
}));

export function openContextMenu(e: React.MouseEvent, items: MenuEntry[]) {
  e.preventDefault();
  e.stopPropagation();
  useMenu.getState().open(e.clientX, e.clientY, items);
}

export function ContextMenuHost() {
  const { x, y, items, close } = useMenu();
  const [pos, setPos] = useState({ x, y });
  useEffect(() => {
    if (!items) return;
    const h = () => close();
    window.addEventListener("mousedown", h);
    window.addEventListener("blur", h);
    window.addEventListener("keydown", h);
    setPos({
      x: Math.min(x, window.innerWidth - 220),
      y: Math.min(y, window.innerHeight - items.length * 30 - 12),
    });
    return () => {
      window.removeEventListener("mousedown", h);
      window.removeEventListener("blur", h);
      window.removeEventListener("keydown", h);
    };
  }, [items, x, y, close]);
  if (!items) return null;
  return (
    <div
      className="fixed z-[90] min-w-[200px] rounded-[8px] border border-line bg-raised p-1 shadow-[var(--shadow-pop)]"
      style={{ left: pos.x, top: pos.y }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {items.map((it, i) =>
        "separator" in it && it.separator ? (
          <div key={i} className="mx-1 my-1 h-px bg-line" />
        ) : (
          <button
            key={i}
            disabled={(it as MenuItem).disabled}
            className={`flex w-full items-center gap-2.5 rounded-[5px] px-2 py-[5px] text-left text-[12.5px] hover:bg-hover disabled:opacity-40 ${(it as MenuItem).danger ? "text-danger" : ""}`}
            onClick={() => {
              close();
              (it as MenuItem).onClick();
            }}
          >
            <span className="grid w-4 place-items-center text-muted">{(it as MenuItem).icon}</span>
            {(it as MenuItem).label}
          </button>
        ),
      )}
    </div>
  );
}
