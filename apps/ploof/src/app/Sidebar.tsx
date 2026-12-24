import { Archive, BrushCleaning, Gauge, Settings, type LucideIcon } from "lucide-react";
import { cn } from "@fizz/ui";
import { useWorkspace, type Area } from "@/stores/workspace";
import { t } from "@/i18n";

export const AREAS: { id: Area; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "clean", label: "Clean", icon: BrushCleaning },
  { id: "quarantine", label: "Quarantine", icon: Archive },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const { area, go } = useWorkspace();
  return (
    <nav className="flex w-[200px] shrink-0 flex-col gap-0.5 border-r border-line bg-sidebar p-2">
      {AREAS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => go(id)}
          className={cn(
            "flex h-8 items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[13px]",
            area === id ? "bg-active font-medium text-text" : "text-muted hover:bg-hover",
          )}
        >
          <Icon size={15} className={area === id ? "text-accent" : undefined} />
          {t(label)}
        </button>
      ))}
    </nav>
  );
}
