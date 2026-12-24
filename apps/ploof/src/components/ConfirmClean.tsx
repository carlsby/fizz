import { Modal } from "@fizz/ui";
import { formatBytes } from "@/lib/format";
import { t } from "@/i18n";

/** Asks before a clean, saying how much it moves and whether it goes to quarantine. */
export function ConfirmClean({
  open,
  name,
  bytes,
  count,
  quarantined,
  onConfirm,
  onClose,
}: {
  open: boolean;
  name: string;
  bytes: number;
  count: number;
  quarantined: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Clean {name}?", { name })}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {quarantined ? t("Move to quarantine") : t("Remove")}
          </button>
        </>
      }
    >
      <p>
        {count === 1
          ? t("1 item, {size}.", { size: formatBytes(bytes) })
          : t("{n} items, {size}.", { n: count, size: formatBytes(bytes) })}
      </p>
      <p className="mt-2">
        {quarantined
          ? t(
              "They are moved to the quarantine, where you can restore them. The space is freed when the quarantine is emptied.",
            )
          : t(
              "This category skips quarantine, so they are removed straight away. They rebuild themselves when needed.",
            )}
      </p>
    </Modal>
  );
}
