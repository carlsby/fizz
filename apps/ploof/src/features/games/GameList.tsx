import { FolderOpen, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { ErrorBanner, Spinner, toast } from "@fizz/ui";
import { formatBytes, relativeTime } from "@/lib/format";
import { errorMessage, gamesApi, type Game, type Launcher } from "@/lib/ipc";
import { t } from "@/i18n";

export const LAUNCHERS: Record<Launcher, string> = {
  steam: "Steam",
  epic: "Epic",
  battleNet: "Battle.net",
  curseForge: "CurseForge",
};

/** What uninstalling does for each launcher, as the button's tooltip. */
export const UNINSTALL_HINTS: Record<Launcher, string | null> = {
  steam: "Steam asks before it uninstalls the game.",
  epic: "Opens your Epic library, where you can uninstall the game.",
  battleNet: "Opens Installed apps in Windows, where you can uninstall the game.",
  curseForge: null,
};

/** "Never played", "Unknown" or how long ago. */
export function lastPlayedText(lastPlayed: number | null): string {
  if (lastPlayed === null) return t("Unknown");
  if (lastPlayed === 0) return t("Never played");
  return relativeTime(lastPlayed);
}

/** The installed games, oldest played first, with their size. */
export function GameList() {
  const [games, setGames] = useState<Game[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setGames(await gamesApi.list());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const act = (run: Promise<void>) => run.catch((e: unknown) => toast.error(errorMessage(e)));
  const total = games?.reduce((sum, g) => sum + g.bytes, 0) ?? 0;

  return (
    <section className="rounded-[9px] border border-line bg-panel">
      <div className="flex items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-semibold">{t("Installed games")}</h2>
          <p className="mt-1 text-[12.5px] text-muted">
            {t(
              "Read from Steam, Epic, Battle.net and CurseForge, the game played longest ago first. Games are uninstalled in their own launcher.",
            )}
          </p>
        </div>
        {games && games.length > 0 && (
          <span className="text-[13px] font-semibold tabular-nums">{formatBytes(total)}</span>
        )}
        <button className="btn shrink-0" disabled={loading} onClick={() => void load()}>
          {loading ? <Spinner size={13} /> : <RefreshCw size={13} />} {t("Refresh")}
        </button>
      </div>
      {error && (
        <div className="px-4 pb-4">
          <ErrorBanner message={error} />
        </div>
      )}
      {games && games.length === 0 && (
        <p className="border-t border-line px-4 py-3 text-[12.5px] text-muted">
          {t("No games found.")}
        </p>
      )}
      {games && games.length > 0 && (
        <ul className="border-t border-line py-1">
          {games.map((g) => {
            const hint = UNINSTALL_HINTS[g.launcher];
            return (
              <li
                key={`${g.launcher}:${g.id}`}
                className="flex items-center gap-3 px-4 py-1.5 text-[12.5px] hover:bg-hover"
              >
                <span className="min-w-0 flex-1 truncate" title={g.path}>
                  {g.name}
                </span>
                <span className="badge shrink-0">{LAUNCHERS[g.launcher]}</span>
                <span className="w-[130px] shrink-0 text-right text-subtle">
                  {lastPlayedText(g.lastPlayed)}
                </span>
                <span className="w-[80px] shrink-0 text-right tabular-nums">
                  {formatBytes(g.bytes)}
                </span>
                <button
                  className="icon-btn h-7 w-7 shrink-0"
                  title={t("Open folder")}
                  onClick={() => void act(gamesApi.openFolder(g.launcher, g.id))}
                >
                  <FolderOpen size={13} />
                </button>
                <button
                  className="btn h-7 w-[104px] shrink-0 justify-center"
                  disabled={!hint}
                  title={hint ? t(hint) : t("Remove mod packs further down.")}
                  onClick={() => void act(gamesApi.uninstall(g.launcher, g.id))}
                >
                  {t("Uninstall")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
