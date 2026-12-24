import { RefreshCw } from "lucide-react";
import { CleanerCard } from "./CleanerCard";
import { useCleaners } from "@/stores/cleaners";
import { useScans } from "@/stores/scans";
import { t } from "@/i18n";

export function Clean() {
  const cleaners = useCleaners((s) => s.list);
  const scan = useScans((s) => s.scan);
  return (
    <div className="mx-auto flex max-w-[920px] flex-col gap-3 p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold">{t("Clean")}</h1>
          <p className="mt-1 text-[12.5px] text-muted">
            {t(
              "Scan a category to see what it would move before anything happens. Nothing is touched until you clean.",
            )}
          </p>
        </div>
        <button className="btn shrink-0" onClick={() => cleaners.forEach((c) => void scan(c.id))}>
          <RefreshCw size={13} /> {t("Scan all")}
        </button>
      </div>
      {cleaners.map((c) => (
        <CleanerCard key={c.id} cleaner={c} />
      ))}
    </div>
  );
}
