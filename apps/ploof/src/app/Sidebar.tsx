import {
  Archive,
  BrushCleaning,
  Code,
  Gamepad2,
  Gauge,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@fizz/ui";
import { useSettings } from "@/stores/settings";
import { useWorkspace, type Area } from "@/stores/workspace";
import { t } from "@/i18n";

export const AREAS: { id: Area; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "clean", label: "Clean", icon: BrushCleaning },
  { id: "developer", label: "Developer", icon: Code },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "quarantine", label: "Quarantine", icon: Archive },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const { area, go } = useWorkspace();
  const developer = useSettings((s) => s.showDeveloper);
  const games = useSettings((s) => s.showGames);
  const areas = AREAS.filter((a) => isShown(a.id, { developer, games }));
  return (
    <nav className="flex w-[200px] shrink-0 flex-col gap-0.5 border-r border-line bg-sidebar p-2">
      {areas.map(({ id, label, icon: Icon }) => (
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

/** Whether an area is shown: Developer and Games only when turned on in settings. */
export function isShown(area: Area, shown: { developer: boolean; games: boolean }): boolean {
  if (area === "developer") return shown.developer;
  if (area === "games") return shown.games;
  return true;
}
