import { KeyRound, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import {
  charsets,
  entropyBits,
  generatePassword,
  generatePin,
  strength,
  type PasswordOptions,
} from "./passwords";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton, Segmented } from "@/components/ui";
import { useTabState } from "@/hooks/useTabState";
import { cn } from "@/lib/utils";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

type Mode = "password" | "pin";
const DEFAULT_OPTS: PasswordOptions = {
  length: 20,
  lower: true,
  upper: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: false,
};
const LEVEL_COLOR = ["bg-danger", "bg-warn", "bg-ok", "bg-accent"];

export default function PasswordGenerator({ tabId }: ToolProps) {
  // Only the options are kept with the tab. Generated passwords live in memory and are never written to disk.
  const [mode, setMode] = useTabState<Mode>(tabId, "mode", "password");
  const [opts, setOpts] = useTabState<PasswordOptions>(tabId, "opts", DEFAULT_OPTS);
  const [pinLength, setPinLength] = useTabState(tabId, "pinLength", 6);
  const [value, setValue] = useState("");

  const generate = () => setValue(mode === "pin" ? generatePin(pinLength) : generatePassword(opts));

  // One new password when the tool opens or an option changes — never on plain re-renders.
  const optionsKey = JSON.stringify([mode, opts, pinLength]);
  useEffect(generate, [optionsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const alphabet = mode === "pin" ? 10 : charsets(opts).join("").length;
  const length = mode === "pin" ? pinLength : opts.length;
  const bits = entropyBits(alphabet, length);
  const s = strength(bits);
  const set = <K extends keyof PasswordOptions>(k: K, v: PasswordOptions[K]) =>
    setOpts({ ...opts, [k]: v });
  const noSets = mode === "password" && alphabet === 0;

  return (
    <>
      <ToolHeader toolId="password" />
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto flex max-w-[760px] flex-col gap-6 px-6 py-6">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: "password", label: t("Password") },
                { value: "pin", label: t("PIN") },
              ]}
            />
            <button className="btn btn-primary ml-auto" onClick={generate} disabled={noSets}>
              <RefreshCw size={13} /> {t("Generate")}
            </button>
          </div>

          <div className="flex items-center gap-3 border-b border-line pb-4">
            <span className="selectable min-w-0 flex-1 break-all text-[22px] font-medium">
              {noSets ? "" : value}
            </span>
            {!noSets && <CopyButton text={value} label={t("Copy")} />}
          </div>
          {noSets && (
            <div className="-mt-4 text-[12.5px] text-warn">
              {t("Choose at least one character type.")}
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="flex h-[6px] flex-1 gap-1">
              {[0, 1, 2, 3].map((l) => (
                <span
                  key={l}
                  className={cn(
                    "flex-1 rounded-full",
                    l <= s.level && !noSets ? LEVEL_COLOR[s.level] : "bg-line",
                  )}
                />
              ))}
            </div>
            <span className="w-[150px] text-right text-[12px] text-muted">
              {noSets ? "—" : `${t(s.label)} · ${t("{n} bits", { n: Math.round(bits) })}`}
            </span>
          </div>

          <div className="grid gap-5 border-t border-line pt-5">
            <label className="flex items-center gap-4">
              <span className="label w-[90px]">{t("Length")}</span>
              <input
                type="range"
                className="flex-1 accent-[var(--accent)]"
                min={mode === "pin" ? 4 : 8}
                max={mode === "pin" ? 12 : 128}
                value={length}
                onChange={(e) =>
                  mode === "pin"
                    ? setPinLength(Number(e.target.value))
                    : set("length", Number(e.target.value))
                }
              />
              <span className="mono w-[36px] text-right text-[13px]">{length}</span>
            </label>
            {mode === "password" && (
              <div className="flex items-start gap-4">
                <span className="label w-[90px] pt-0.5">{t("Characters")}</span>
                <div className="flex flex-wrap gap-x-5 gap-y-2.5 text-[12.5px]">
                  {(
                    [
                      ["lower", "a–z"],
                      ["upper", "A–Z"],
                      ["digits", "0–9"],
                      ["symbols", "!@#$…"],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        className="accent-[var(--accent)]"
                        checked={opts[k]}
                        onChange={(e) => set(k, e.target.checked)}
                      />
                      <span className="mono">{label}</span>
                    </label>
                  ))}
                  <label className="flex items-center gap-1.5" title={t("Leaves out I l 1 O 0 o")}>
                    <input
                      type="checkbox"
                      className="accent-[var(--accent)]"
                      checked={opts.excludeAmbiguous}
                      onChange={(e) => set("excludeAmbiguous", e.target.checked)}
                    />
                    {t("Avoid look-alikes")}
                  </label>
                </div>
              </div>
            )}
          </div>

          <p className="flex items-center gap-2 text-[11.5px] text-subtle">
            <KeyRound size={12} />{" "}
            {t(
              "Generated locally with the operating system's secure random source. Nothing is saved or sent anywhere.",
            )}
          </p>
        </div>
      </div>
    </>
  );
}
