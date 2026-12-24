import { folderPath } from "../folders";
import { Modal } from "../Modal";
import type { Backup, Folder, Note } from "../types";
import { countFolders, countNotes } from "../i18n/counts";
import { t } from "../i18n";

/** What the dialog asks to confirm. */
export type ConfirmAction =
  | { type: "deleteFolder"; folder: Folder }
  | { type: "deleteNote"; note: Note }
  | { type: "import"; imported: Backup; fileName: string; legacy?: boolean };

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
  // Where a deleted folder's contents go: its parent, or the top level.
  const parent =
    action.type === "deleteFolder" ? folderPath(folders, action.folder.id).at(-2) : undefined;
  return (
    <Modal
      title={
        action.type === "deleteFolder"
          ? t("Remove the folder?")
          : action.type === "deleteNote"
            ? t("Delete the note for good?")
            : action.legacy
              ? t("Import from the old Noot?")
              : t("Import the backup?")
      }
      onClose={onClose}
    >
      <p className="modal-description">
        {action.type === "deleteFolder"
          ? parent
            ? t(
                "The folder “{name}” will be removed. Its subfolders and notes are kept and move to “{parent}”.",
                { name: action.folder.name, parent: parent.name },
              )
            : t(
                "The folder “{name}” will be removed. Its subfolders and notes are kept and move up to the top level.",
                { name: action.folder.name },
              )
          : action.type === "deleteNote"
            ? t("“{title}” will be deleted for good. This cannot be undone.", {
                title: action.note.title || t("Untitled note"),
              })
            : t(
                action.legacy
                  ? "{notes} and {folders} will be added from {file}. Your existing notes are kept, and anything already imported is skipped. The old Noot is not changed."
                  : "{notes} and {folders} will be added from {file}. Your existing notes are kept. The import creates new copies.",
                {
                  notes: countNotes(action.imported.notes.length),
                  folders: countFolders(action.imported.folders.length),
                  file: action.fileName,
                },
              )}
      </p>
      <div className="modal-actions">
        <button className="secondary-button" disabled={busy} onClick={onClose}>
          {t("Cancel")}
        </button>
        <button
          className={action.type === "import" ? "primary-button" : "danger-button"}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? t("Working…") : action.type === "import" ? t("Import") : t("Remove")}
        </button>
      </div>
    </Modal>
  );
}
