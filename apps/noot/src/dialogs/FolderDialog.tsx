import { useState } from "react";
import { Modal } from "../Modal";
import type { Folder } from "../types";
import { t } from "../i18n";

interface FolderDialogProps {
  /** The folder to rename. Without it, a new folder is created. */
  folder?: Folder | undefined;
  /** The folder a new folder goes in, if it is a subfolder. */
  parent?: string | undefined;
  /** True while the folder is being saved. */
  busy: boolean;
  onSave: (name: string) => void;
  onDelete: (folder: Folder) => void;
  onClose: () => void;
}

/** Names a new folder, or renames or deletes an existing one. */
export function FolderDialog({
  folder,
  parent,
  busy,
  onSave,
  onDelete,
  onClose,
}: FolderDialogProps) {
  const [name, setName] = useState(folder?.name ?? "");
  return (
    <Modal
      title={folder ? t("Manage folder") : parent ? t("New subfolder") : t("New folder")}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(name);
        }}
      >
        <label className="field-label" htmlFor="folder-name">
          {t("Folder name")}
        </label>
        <input
          id="folder-name"
          className="text-input"
          autoFocus
          maxLength={80}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("For example Travel")}
        />
        <div className="modal-actions">
          {folder && (
            <button
              type="button"
              className="text-button danger-text"
              onClick={() => onDelete(folder)}
            >
              {t("Remove folder")}
            </button>
          )}
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="primary-button" disabled={busy || !name.trim()}>
            {busy ? t("Saving…") : folder ? t("Save name") : t("Create folder")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
