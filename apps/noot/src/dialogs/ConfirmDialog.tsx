import { folderPath } from "../folders";
import { Modal } from "../Modal";
import type { Backup, Folder, Note } from "../types";

/** What the dialog asks to confirm. */
export type ConfirmAction =
  | { type: "deleteFolder"; folder: Folder }
  | { type: "deleteNote"; note: Note }
  | { type: "import"; imported: Backup; fileName: string };

interface ConfirmDialogProps {
  action: ConfirmAction;
  /** All folders, to say where a deleted folder's contents go. */
  folders: Folder[];
  /** True while the action runs. */
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Asks before deleting a folder or a note for good, or importing a backup. */
export function ConfirmDialog({ action, folders, busy, onConfirm, onClose }: ConfirmDialogProps) {
  return (
    <Modal
      title={
        action.type === "deleteFolder"
          ? "Ta bort mappen?"
          : action.type === "deleteNote"
            ? "Radera anteckningen permanent?"
            : "Importera säkerhetskopia?"
      }
      onClose={onClose}
    >
      <p className="modal-description">
        {action.type === "deleteFolder"
          ? `Mappen ”${action.folder.name}” tas bort. Undermappar och anteckningar behålls och flyttas ${folderPath(folders, action.folder.id).length > 1 ? `till ”${folderPath(folders, action.folder.id).at(-2)?.name}”` : "upp till översta nivån"}.`
          : action.type === "deleteNote"
            ? `”${action.note.title || "Namnlös anteckning"}” raderas permanent. Det går inte att ångra.`
            : `${action.imported.notes.length} anteckningar och ${action.imported.folders.length} mappar läggs till från ${action.fileName}. Dina befintliga anteckningar behålls. Importen skapar nya kopior.`}
      </p>
      <div className="modal-actions">
        <button className="secondary-button" disabled={busy} onClick={onClose}>
          Avbryt
        </button>
        <button
          className={action.type === "import" ? "primary-button" : "danger-button"}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? "Arbetar…" : action.type === "import" ? "Importera" : "Ta bort"}
        </button>
      </div>
    </Modal>
  );
}
