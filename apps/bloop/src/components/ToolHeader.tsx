import { Star } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/stores/workspace";
import { getTool } from "@/tools/registry";
import { t } from "@/i18n";

/** Header row shown at the top of every tool workspace. */
export function ToolHeader({ toolId, children }: { toolId: string; children?: ReactNode }) {
  const tool = getTool(toolId);
  const favorites = useWorkspace((s) => s.favorites);
  const toggleFavorite = useWorkspace((s) => s.toggleFavorite);
  if (!tool) return null;
  const Icon = tool.icon;
  const fav = favorites.includes(toolId);
  return (
    <div className="flex h-[42px] shrink-0 items-center gap-2.5 border-b border-line bg-panel px-3.5">
      <Icon size={16} className="text-accent" />
      <h1 className="text-[13.5px] font-semibold">{t(tool.name)}</h1>
      <span className="hidden truncate text-[12px] text-subtle lg:inline">
        {t(tool.description)}
      </span>
      <button
        className={cn("icon-btn h-6 w-6", fav && "is-on")}
        title={fav ? t("Remove from favorites") : t("Add to favorites")}
        onClick={() => toggleFavorite(toolId)}
      >
        <Star size={13} fill={fav ? "currentColor" : "none"} />
      </button>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}
