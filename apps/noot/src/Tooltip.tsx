import { useEffect, useRef, useState } from "react";

// One shared tooltip for the whole app. Elements describe their own text:
//   data-tip="Fetstil"       text
//   data-keys="Ctrl B"       keyboard shortcut (optional)
//   data-tip-clipped         only show when the text in the element is cut off
const DELAY = 450;
const GAP = 7;

/** The element the tooltip is for, and whether its tooltip has been shown yet. */
interface Target {
  el: HTMLElement;
  shown: boolean;
}

interface Tip {
  text: string | undefined;
  keys: string | undefined;
  rect: DOMRect;
}

const isClipped = (el: Element) =>
  [el, ...el.querySelectorAll("*")].some((n) => n.scrollWidth > n.clientWidth + 1 && n.clientWidth);

export function Tooltip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    let timer = 0;
    let target: Target | null = null;
    let hiddenAt = 0;
    const hide = () => {
      clearTimeout(timer);
      if (target?.shown) hiddenAt = Date.now();
      target = null;
      setTip(null);
    };
    const show = (el: HTMLElement | null) => {
      if (target?.el === el) return;
      hide();
      if (!el || el.getAttribute("aria-expanded") === "true") return;
      if (el.hasAttribute("data-tip-clipped") && !isClipped(el)) return;
      const current: Target = (target = { el, shown: false });
      // Moving straight from one button to the next skips the delay.
      timer = window.setTimeout(
        () => {
          if (!el.isConnected) return;
          current.shown = true;
          setPos(null);
          setTip({ text: el.dataset.tip, keys: el.dataset.keys, rect: el.getBoundingClientRect() });
        },
        Date.now() - hiddenAt < 250 ? 0 : DELAY,
      );
    };
    // The target may be the document or a text node, which have no closest().
    const find = (node: EventTarget | null) =>
      (node as Element | null)?.closest?.<HTMLElement>("[data-tip]") || null;
    const over = (e: Event) => {
      if ((e as PointerEvent).pointerType !== "touch") show(find(e.target));
    };
    const focus = (e: Event) => {
      const el = find(e.target);
      if (el?.matches(":focus-visible")) show(el);
    };
    const listeners: [EventTarget, string, EventListener][] = [
      [document, "pointerover", over],
      [document, "focusin", focus],
      [document, "focusout", hide],
      [document, "pointerdown", hide],
      [document, "keydown", hide],
      [document, "scroll", hide],
      [document.documentElement, "pointerleave", hide],
      [window, "blur", hide],
    ];
    for (const [on, type, fn] of listeners) on.addEventListener(type, fn, true);
    return () => {
      clearTimeout(timer);
      for (const [on, type, fn] of listeners) on.removeEventListener(type, fn, true);
    };
  }, []);

  // The popover puts the tooltip in the top layer, above dialogs as well.
  useEffect(() => {
    const el = ref.current;
    if (!tip || !el) return;
    if (!el.matches(":popover-open")) el.showPopover();
    const { width, height } = el.getBoundingClientRect();
    const { rect } = tip;
    const below = rect.bottom + GAP + height < innerHeight - 6;
    setPos({
      left: Math.max(6, Math.min(rect.left + rect.width / 2 - width / 2, innerWidth - width - 6)),
      top: below ? rect.bottom + GAP : rect.top - height - GAP,
    });
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={ref}
      className={`tooltip ${pos ? "visible" : ""}`}
      popover="manual"
      aria-hidden="true"
      style={pos || { left: 0, top: 0 }}
    >
      <span>{tip.text}</span>
      {tip.keys && (
        <span className="tooltip-keys">
          {tip.keys.split(" ").map((key) => (
            <kbd key={key}>{key}</kbd>
          ))}
        </span>
      )}
    </div>
  );
}
