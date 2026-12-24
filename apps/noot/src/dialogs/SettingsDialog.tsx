import type { CSSProperties } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Moon, Sun } from "lucide-react";
import { version } from "../../package.json";
import * as ipc from "../lib/ipc";
import { Modal } from "../Modal";
import type { Theme } from "../types";

interface SettingsDialogProps {
  theme: Theme;
  onTheme: (theme: Theme) => void;
  /** Editor font size in pixels, 14–20. */
  fontSize: number;
  onFontSize: (size: number) => void;
  /** Disables the backup buttons while an export or import runs. */
  busy: boolean;
  onExport: () => void;
  /** Opens the file picker for a backup to import. */
  onImport: () => void;
  onClose: () => void;
}

/** Theme, font size, and exporting and importing backups. */
export function SettingsDialog({
  theme,
  onTheme,
  fontSize,
  onFontSize,
  busy,
  onExport,
  onImport,
  onClose,
}: SettingsDialogProps) {
  return (
    <Modal title="Inställningar" wide onClose={onClose}>
      <div className="setting-row">
        <div>
          <strong>Utseende</strong>
          <span>Välj ljus eller mörk arbetsyta.</span>
        </div>
        <div className="theme-switch">
          <button
            aria-pressed={theme === "light"}
            className={theme === "light" ? "active" : ""}
            onClick={() => onTheme("light")}
          >
            <Sun size={16} />
            Ljust
          </button>
          <button
            aria-pressed={theme === "dark"}
            className={theme === "dark" ? "active" : ""}
            onClick={() => onTheme("dark")}
          >
            <Moon size={16} />
            Mörkt
          </button>
        </div>
      </div>
      <div className="setting-row">
        <div>
          <label htmlFor="font-size">
            <strong>Textstorlek</strong>
          </label>
          <span>För texten i dina anteckningar.</span>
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
      <div className="settings-section">
        <h3>Säkerhetskopiering</h3>
        <p>
          {ipc.native
            ? "Anteckningarna sparas lokalt i en SQLite-databas. Exportera en säkerhetskopia för att spara en extra kopia eller flytta till en annan dator."
            : "Det här är webbförhandsvisningen. Anteckningarna sparas i webbläsaren, separat från skrivbordsappen. Exportera dem innan du rensar webbläsardata."}
        </p>
        <div className="backup-actions">
          <button className="secondary-button" disabled={busy} onClick={onExport}>
            <ArrowDownToLine size={16} />
            Exportera säkerhetskopia
          </button>
          <button className="secondary-button" disabled={busy} onClick={onImport}>
            <ArrowUpFromLine size={16} />
            Importera
          </button>
        </div>
      </div>
      <div className="settings-about">
        <img src="/noot.svg" width="28" height="28" alt="" />
        <span>
          Noot Next <span className="muted">{version}</span>
        </span>
      </div>
    </Modal>
  );
}
