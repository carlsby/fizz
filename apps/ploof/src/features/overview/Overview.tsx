import { HardDrive } from "lucide-react";
import { useEffect, useState } from "react";
import { ErrorBanner, Spinner, toast } from "@fizz/ui";
import { cleanerText } from "@/cleaners/registry";
import { SizeBar } from "@/components/SizeBar";
import { formatBytes } from "@/lib/format";
import { errorMessage, systemApi, type Drive } from "@/lib/ipc";
import { useCleaners } from "@/stores/cleaners";
import { useQuarantine } from "@/stores/quarantine";
import { selectedBytes, useScans } from "@/stores/scans";
import { t } from "@/i18n";

export function Overview() {
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const version = useQuarantine((s) => s.version);

  useEffect(() => {
    systemApi
      .drives()
      .then(setDrives)
      .catch((e) => setError(errorMessage(e)));
  }, [version]);

  return (
    <div className="mx-auto flex max-w-[920px] flex-col gap-6 p-6">
      <div>
        <h1 className="text-[20px] font-semibold">{t("Overview")}</h1>
        <p className="mt-1 text-[12.5px] text-muted">
          {t("Disk usage per drive, and a quick clean of everything marked safe.")}
        </p>
      </div>
      {error && <ErrorBanner message={error} />}
      <section className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
        {drives === null && <Spinner />}
        {drives?.map((d) => (
          <div key={d.root} className="rounded-[9px] border border-line bg-panel p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <HardDrive size={15} className="text-accent" />
              {d.root}
            </div>
            <SizeBar used={d.total - d.free} total={d.total} className="mt-3" />
            <div className="mt-2 flex justify-between text-[12px] text-muted">
              <span>{t("{size} free", { size: formatBytes(d.free) })}</span>
              <span>{t("of {size}", { size: formatBytes(d.total) })}</span>
            </div>
          </div>
        ))}
      </section>
      <QuickClean />
    </div>
  );
}

/** Scans every safe category, then cleans them all after one click. */
function QuickClean() {
  const cleaners = useCleaners((s) => s.list);
  const safe = cleaners.filter((c) => c.safety === "safe" && !c.needsAdmin);
  const byId = useScans((s) => s.byId);
  const { scan, clean } = useScans();
  const [running, setRunning] = useState(false);
  const scanned = safe.filter((c) => byId[c.id]?.status === "scanned");
  const total = scanned.reduce((sum, c) => sum + selectedBytes(byId[c.id]), 0);
  const scanning = safe.some((c) => byId[c.id]?.status === "scanning");

  const cleanAll = async () => {
    setRunning(true);
    let freed = 0;
    let moved = 0;
    for (const c of scanned) {
      const result = await clean(c.id);
      if (result?.quarantined) moved += result.bytes;
      else if (result) freed += result.bytes;
    }
    setRunning(false);
    toast.ok(
      t("Freed {freed}, moved {moved} to quarantine.", {
        freed: formatBytes(freed),
        moved: formatBytes(moved),
      }),
    );
  };

  return (
    <section className="rounded-[9px] border border-line bg-panel p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-semibold">{t("Quick Clean")}</h2>
          <p className="text-[12.5px] text-muted">
            {t("Only categories marked safe are included.")}
          </p>
        </div>
        <button
          className="btn"
          disabled={scanning || running}
          onClick={() => safe.forEach((c) => void scan(c.id))}
        >
          {scanning && <Spinner size={13} />}
          {t("Scan")}
        </button>
        <button
          className="btn btn-primary"
          disabled={running || scanning || scanned.length === 0 || total === 0}
          onClick={cleanAll}
        >
          {running && <Spinner size={13} />}
          {scanned.length > 0 ? t("Clean {size}", { size: formatBytes(total) }) : t("Clean")}
        </button>
      </div>
      {scanned.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-[12.5px]">
          {scanned.map((c) => (
            <li key={c.id} className="flex justify-between text-muted">
              <span>{t(cleanerText(c.id).name)}</span>
              <span className="tabular-nums">{formatBytes(selectedBytes(byId[c.id]))}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
