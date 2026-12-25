import { FolderOpen } from "lucide-react";
import { FontSelect, Segmented, Switch } from "@fizz/ui";
import { MONO_FONTS, UI_FONTS, UI_SCALES } from "@fizz/theme";
import { CLEANERS } from "@/cleaners/registry";
import { expire } from "@/app/bootstrap";
import { systemApi, type KeepFor } from "@/lib/ipc";
import { useCleaners } from "@/stores/cleaners";
import { skipsQuarantine } from "@/stores/scans";
import { useSettings, type ThemeMode } from "@/stores/settings";
import { t, type LanguageSetting } from "@/i18n";

type KeepChoice = "immediately" | "7" | "30" | "size";
const GB = 1024 ** 3;

function keepChoice(keep: KeepFor): KeepChoice {
  if (keep.kind === "immediately") return "immediately";
  if (keep.kind === "upTo") return "size";
  return keep.days >= 30 ? "30" : "7";
}

export function Settings() {
  const s = useSettings();
  const cleaners = useCleaners((c) => c.list);

  const setKeep = (keep: KeepFor) => {
    s.set("keep", keep);
    void expire();
  };
  const choice = keepChoice(s.keep);

  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-6 p-6">
      <h1 className="text-[20px] font-semibold">{t("Settings")}</h1>

      <Section title={t("Appearance")}>
        <Row label={t("Theme")}>
          <Segmented<ThemeMode>
            value={s.theme}
            onChange={(v) => s.set("theme", v)}
            options={[
              { value: "system", label: t("System") },
              { value: "light", label: t("Light") },
              { value: "dark", label: t("Dark") },
            ]}
          />
        </Row>
        <Row label={t("Interface font")}>
          <FontSelect value={s.uiFont} fonts={UI_FONTS} onChange={(v) => s.set("uiFont", v)} />
        </Row>
        <Row label={t("Font for paths")}>
          <FontSelect
            value={s.monoFont}
            fonts={MONO_FONTS}
            onChange={(v) => s.set("monoFont", v)}
          />
        </Row>
        <Row label={t("Interface scale")} hint={t("Zoom the whole interface.")}>
          <Segmented
            value={String(s.uiScale)}
            onChange={(v) => s.set("uiScale", Number(v))}
            options={UI_SCALES.map((v) => ({
              value: String(v),
              label: `${Math.round(v * 100)}%`,
            }))}
          />
        </Row>
        <Row label={t("Language")}>
          <Segmented<LanguageSetting>
            value={s.language}
            onChange={(v) => s.set("language", v)}
            options={[
              { value: "system", label: t("System") },
              { value: "en", label: "English" },
              { value: "sv", label: "Svenska" },
            ]}
          />
        </Row>
      </Section>

      <Section title={t("Quarantine")}>
        <Row
          label={t("Keep for")}
          hint={t("Expired items are removed at start-up and once an hour while Ploof runs.")}
        >
          <Segmented<KeepChoice>
            value={choice}
            onChange={(v) =>
              setKeep(
                v === "immediately"
                  ? { kind: "immediately" }
                  : v === "size"
                    ? { kind: "upTo", bytes: 10 * GB }
                    : { kind: "days", days: Number(v) },
              )
            }
            options={[
              { value: "immediately", label: t("Immediately") },
              { value: "7", label: t("7 days") },
              { value: "30", label: t("30 days") },
              { value: "size", label: t("Up to a size") },
            ]}
          />
        </Row>
        {s.keep.kind === "upTo" && (
          <Row label={t("Largest size (GB)")}>
            <input
              type="number"
              min={1}
              className="input w-[100px]"
              value={Math.round(s.keep.bytes / GB)}
              onChange={(e) =>
                setKeep({ kind: "upTo", bytes: Math.max(1, Number(e.target.value) || 1) * GB })
              }
            />
          </Row>
        )}
        <p className="text-[12px] text-muted">
          {t(
            "Categories that rebuild themselves can skip quarantine and be removed straight away.",
          )}
        </p>
        {cleaners.map((c) => {
          const text = CLEANERS.find((x) => x.id === c.id);
          return (
            <Row key={c.id} label={t(text?.name ?? c.id)}>
              <Switch
                label={t("Skip quarantine")}
                checked={skipsQuarantine(c.id)}
                onChange={(v) => s.set("skipQuarantine", { ...s.skipQuarantine, [c.id]: v })}
              />
            </Row>
          );
        })}
      </Section>

      <Section title={t("History & data")}>
        <Row label={t("Data folder")}>
          <button className="btn" onClick={() => void systemApi.openDataDir()}>
            <FolderOpen size={13} /> {t("Open")}
          </button>
        </Row>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-[9px] border border-line bg-panel p-4">
      <h2 className="section-title">{title}</h2>
      {children}
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[13px]">{label}</div>
        {hint && <div className="text-[12px] text-subtle">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
