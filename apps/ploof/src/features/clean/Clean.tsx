import { RefreshCw } from "lucide-react";
import { CleanerCard } from "./CleanerCard";
import { GameList } from "@/features/games/GameList";
import { cleanerText, type CleanerArea } from "@/cleaners/registry";
import { useCleaners } from "@/stores/cleaners";
import { useScans } from "@/stores/scans";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { t } from "@/i18n";

const INTROS: Record<CleanerArea, { title: string; intro: string }> = {
  clean: {
    title: "Clean",
    intro:
      "Scan a category to see what it would move before anything happens. Nothing is touched until you clean.",
  },
  games: {
    title: "Games",
    intro:
      "Installed games with when you last played them, and mod packs and recordings you may no longer need.",
  },
  developer: {
    title: "Developer",
    intro:
      "Build folders and package caches from your projects and tools. They come back when you install or build again.",
  },
};

/** The cleaners of one view, each with its own scan, preview and clean. */
export function Clean({ area }: { area: CleanerArea }) {
  const all = useCleaners((s) => s.list);
  const hidden = useSettings((s) => s.hiddenGameParts);
  const cleaners = all.filter(
    (c) => cleanerText(c.id).area === area && !(area === "games" && hidden.includes(c.id)),
  );
  const scan = useScans((s) => s.scan);
  const { title, intro } = INTROS[area];
  return (
    <div className="mx-auto flex max-w-[920px] flex-col gap-3 p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold">{t(title)}</h1>
          <p className="mt-1 text-[12.5px] text-muted">{t(intro)}</p>
        </div>
        <button className="btn shrink-0" onClick={() => cleaners.forEach((c) => void scan(c.id))}>
          <RefreshCw size={13} /> {t("Scan all")}
        </button>
      </div>
      {area === "developer" && <ProjectFolders />}
      {area === "games" && !hidden.includes("installed-games") && <GameList />}
      {cleaners.map((c) => (
        <CleanerCard key={c.id} cleaner={c} />
      ))}
    </div>
  );
}

function ProjectFolders() {
  const roots = useSettings((s) => s.projectRoots);
  const go = useWorkspace((s) => s.go);
  return (
    <p className="text-[12.5px] text-muted">
      {roots.length === 0
        ? t("Projects are looked for in your user folder.")
        : t("Projects are looked for in {folders}.", { folders: roots.join(", ") })}{" "}
      <button className="text-accent hover:underline" onClick={() => go("settings")}>
        {t("Change")}
      </button>
    </p>
  );
}
