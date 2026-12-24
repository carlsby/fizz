import { useState } from "react";
import { Modal } from "../Modal";
import type { Folder } from "../types";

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
    <Modal title={folder ? "Hantera mapp" : parent ? "Ny undermapp" : "Ny mapp"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(name);
        }}
      >
        <label className="field-label" htmlFor="folder-name">
          Mappnamn
        </label>
        <input
          id="folder-name"
          className="text-input"
          autoFocus
          maxLength={80}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Till exempel Resor"
        />
        <div className="modal-actions">
          {folder && (
            <button
              type="button"
              className="text-button danger-text"
              onClick={() => onDelete(folder)}
            >
              Ta bort mapp
            </button>
          )}
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>
            Avbryt
          </button>
          <button className="primary-button" disabled={busy || !name.trim()}>
            {busy ? "Sparar…" : folder ? "Spara namn" : "Skapa mapp"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
