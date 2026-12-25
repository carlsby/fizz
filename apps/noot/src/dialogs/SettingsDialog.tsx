import type { CSSProperties } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Moon, Sun } from "lucide-react";
import { version } from "../../package.json";
import * as ipc from "../lib/ipc";
import { Modal } from "../Modal";
import type { Theme } from "../types";
import { LANGUAGES, languageSetting, setLanguage, t, useLang } from "../i18n";

interface SettingsDialogProps {
  theme: Theme;
  onTheme: (theme: Theme) => void;
  /** Editor font size in pixels, 14–20. */
  fontSize: number;
  onFontSize: (size: number) => void;
  /** Whether Noot looks for a new version on GitHub. */
  checkUpdates: boolean;
  onCheckUpdates: (on: boolean) => void;
  /** Disables the backup buttons while an export or import runs. */
  busy: boolean;
  onExport: () => void;
  /** Opens the file picker for a backup to import. */
  onImport: () => void;
  /** Imports the notes from Noot 1.x. */
  onImportLegacy: () => void;
  onClose: () => void;
}

/** Theme, font size, and exporting and importing backups. */
export function SettingsDialog({
  theme,
  onTheme,
  fontSize,
  onFontSize,
  checkUpdates,
  onCheckUpdates,
  busy,
  onExport,
  onImport,
  onImportLegacy,
  onClose,
}: SettingsDialogProps) {
  useLang();
  const language = languageSetting();
  return (
    <Modal title={t("Settings")} wide onClose={onClose}>
      <div className="setting-row">
        <div>
          <strong>{t("Appearance")}</strong>
          <span>{t("Choose a light or dark workspace.")}</span>
        </div>
        <div className="theme-switch">
          <button
            aria-pressed={theme === "light"}
            className={theme === "light" ? "active" : ""}
            onClick={() => onTheme("light")}
          >
            <Sun size={16} />
            {t("Light")}
          </button>
          <button
            aria-pressed={theme === "dark"}
            className={theme === "dark" ? "active" : ""}
            onClick={() => onTheme("dark")}
          >
            <Moon size={16} />
            {t("Dark")}
          </button>
        </div>
      </div>
      <div className="setting-row">
        <div>
          <label htmlFor="font-size">
            <strong>{t("Text size")}</strong>
          </label>
          <span>{t("For the text in your notes.")}</span>
        </div>
        <div className="font-range">
          <input
            id="font-size"
            type="range"
            min="14"
            max="20"
            style={{ "--fill": `${((fontSize - 14) / 6) * 100}%` } as CSSProperties}
            value={fontSize}
            onChange={(e) => onFontSize(Number(e.target.value))}
          />
          <span>{fontSize} px</span>
        </div>
      </div>
      <div className="setting-row">
        <div>
          <strong>{t("Updates")}</strong>
          <span>
            {t(
              "Looks for a new version on GitHub at start-up. Nothing is downloaded until you click Update.",
            )}
          </span>
        </div>
        <div className="theme-switch">
          {[
            { on: true, name: t("On") },
            { on: false, name: t("Off") },
          ].map(({ on, name }) => (
            <button
              key={name}
              aria-pressed={checkUpdates === on}
              className={checkUpdates === on ? "active" : ""}
              onClick={() => onCheckUpdates(on)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="setting-row">
        <div>
          <strong>{t("Language")}</strong>
          <span>{t("System follows the language Windows uses.")}</span>
        </div>
        <div className="theme-switch">
          {[{ id: "system" as const, name: t("System") }, ...LANGUAGES].map(({ id, name }) => (
            <button
              key={id}
              aria-pressed={language === id}
              className={language === id ? "active" : ""}
              onClick={() => setLanguage(id)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="settings-section">
        <h3>{t("Backups")}</h3>
        <p>
          {ipc.native
            ? t(
                "Your notes are stored locally in an SQLite database. Export a backup to keep an extra copy or to move to another computer.",
              )
            : t(
                "This is the browser preview. Notes are stored in the browser, separate from the desktop app. Export them before you clear browser data.",
              )}
        </p>
        <div className="backup-actions">
          <button className="secondary-button" disabled={busy} onClick={onExport}>
            <ArrowDownToLine size={16} />
            {t("Export backup")}
          </button>
          <button className="secondary-button" disabled={busy} onClick={onImport}>
            <ArrowUpFromLine size={16} />
            {t("Import")}
          </button>
          <button className="secondary-button" disabled={busy} onClick={onImportLegacy}>
            <ArrowUpFromLine size={16} />
            {t("Import from the old Noot")}
          </button>
        </div>
      </div>
      <div className="settings-about">
        <img src="/noot.svg" width="28" height="28" alt="" />
        <span>
          Noot <span className="muted">{version}</span>
        </span>
      </div>
    </Modal>
  );
}
