import { cn } from "@fizz/ui";

/** A bar showing how full something is: `used` of `total`. */
export function SizeBar({
  used,
  total,
  className,
}: {
  used: number;
  total: number;
  className?: string;
}) {
  const share = total > 0 ? Math.min(1, used / total) : 0;
  const tone = share > 0.9 ? "bg-danger" : share > 0.75 ? "bg-warn" : "bg-accent";
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-sunken", className)}>
      <div className={cn("h-full rounded-full", tone)} style={{ width: `${share * 100}%` }} />
    </div>
  );
}
