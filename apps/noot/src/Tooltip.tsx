import { useEffect, useRef, useState } from "react";

// One shared tooltip for the whole app. Elements describe their own text:
//   data-tip="Fetstil"       text
//   data-keys="Ctrl B"       keyboard shortcut (optional)
//   data-tip-clipped         only show when the text in the element is cut off
const DELAY = 450;
const GAP = 7;

const isClipped = (el) =>
  [el, ...el.querySelectorAll("*")].some((n) => n.scrollWidth > n.clientWidth + 1 && n.clientWidth);

export function Tooltip() {
  const ref = useRef(null);
  const [tip, setTip] = useState(null);
  const [pos, setPos] = useState(null);

  useEffect(() => {
    let timer = 0;
    let target = null;
    let hiddenAt = 0;
    const hide = () => {
      clearTimeout(timer);
      if (target?.shown) hiddenAt = Date.now();
      target = null;
      setTip(null);
    };
    const show = (el) => {
      if (target?.el === el) return;
      hide();
      if (!el || el.getAttribute("aria-expanded") === "true") return;
      if (el.hasAttribute("data-tip-clipped") && !isClipped(el)) return;
      const current = (target = { el, shown: false });
      // Moving straight from one button to the next skips the delay.
      timer = setTimeout(
        () => {
          if (!el.isConnected) return;
          current.shown = true;
          setPos(null);
          setTip({ text: el.dataset.tip, keys: el.dataset.keys, rect: el.getBoundingClientRect() });
        },
        Date.now() - hiddenAt < 250 ? 0 : DELAY,
      );
    };
    const find = (node) => node.closest?.("[data-tip]") || null;
    const over = (e) => {
      if (e.pointerType !== "touch") show(find(e.target));
    };
    const focus = (e) => {
      const el = find(e.target);
      if (el?.matches(":focus-visible")) show(el);
    };
    const listeners = [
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
