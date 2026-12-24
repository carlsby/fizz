import { useState } from "react";
import { Modal } from "../Modal";

interface LinkDialogProps {
  /** The link's address now, or empty for a new link. */
  current: string;
  /** Called with the address typed, or with "" to remove the link. */
  onApply: (input: string) => void;
  onClose: () => void;
}

/** Asks for a link address in the editor. */
export function LinkDialog({ current, onApply, onClose }: LinkDialogProps) {
  const [url, setUrl] = useState(current);
  return (
    <Modal title={current ? "Redigera länk" : "Lägg till länk"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onApply(url);
        }}
      >
        <label className="field-label" htmlFor="link-url">
          Adress
        </label>
        <input
          id="link-url"
          className="text-input"
          type="url"
          autoFocus
          maxLength={2000}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://exempel.se"
        />
        <div className="modal-actions">
          {current && (
            <button type="button" className="text-button danger-text" onClick={() => onApply("")}>
              Ta bort länk
            </button>
          )}
          <button type="button" className="secondary-button" onClick={onClose}>
            Avbryt
          </button>
          <button className="primary-button" disabled={!url.trim()}>
            Spara
          </button>
        </div>
      </form>
    </Modal>
  );
}
