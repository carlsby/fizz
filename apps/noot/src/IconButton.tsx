import type { ButtonHTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon;
  label: string;
  keys?: string;
};

/** A button that only shows an icon. The label is its tooltip and its accessible name. */
export function IconButton({ icon: Icon, label, keys, children, ...props }: IconButtonProps) {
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
