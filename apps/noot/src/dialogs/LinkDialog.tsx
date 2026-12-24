import { useState } from "react";
import { Modal } from "../Modal";
import { t } from "../i18n";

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
    <Modal title={current ? t("Edit link") : t("Add link")} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onApply(url);
        }}
      >
        <label className="field-label" htmlFor="link-url">
          {t("Address")}
        </label>
        <input
          id="link-url"
          className="text-input"
          type="url"
          autoFocus
          maxLength={2000}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t("https://example.com")}
        />
        <div className="modal-actions">
          {current && (
            <button type="button" className="text-button danger-text" onClick={() => onApply("")}>
              {t("Remove link")}
            </button>
          )}
          <button type="button" className="secondary-button" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="primary-button" disabled={!url.trim()}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
