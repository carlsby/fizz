import { Modal } from "../Modal";
import { t } from "../i18n";

// Each group is a title and its rows; a row is a label and one or more key combinations.
// A function, so the texts are translated when the dialog opens.
const shortcutGroups = (): [string, [string, ...string[]][]][] => [
  [
    t("App"),
    [
      [t("New note"), "Ctrl N"],
      [t("Search this view"), "Ctrl K"],
      [t("Save now"), "Ctrl S"],
      [t("Close dialog or menu"), "Esc"],
    ],
  ],
  [
    t("Text"),
    [
      [t("Bold"), "Ctrl B"],
      [t("Italic"), "Ctrl I"],
      [t("Underline"), "Ctrl U"],
      [t("Strikethrough"), "Ctrl Shift X"],
      [t("Clear formatting"), t("Ctrl Space")],
    ],
  ],
  [
    t("Paragraphs"),
    [
      [t("Heading 1, 2 or 3"), "Ctrl 1", "Ctrl 2", "Ctrl 3"],
      [t("Body text"), "Ctrl 0"],
      [t("Numbered list"), "Ctrl Shift 7"],
      [t("Bulleted list"), "Ctrl Shift 8"],
      [t("Checklist"), "Ctrl Shift 9"],
      [t("Check off item"), "Ctrl Enter"],
      [t("Change list indent"), "Tab", "Shift Tab"],
    ],
  ],
  [
    t("Editing"),
    [
      [t("Undo"), "Ctrl Z"],
      [t("Redo"), "Ctrl Y"],
      [t("Add or edit link"), "Ctrl L"],
      [t("Open link"), t("Ctrl Click")],
      [t("Paste without formatting"), "Ctrl Shift V"],
    ],
  ],
];

/** Lists Noot's keyboard shortcuts. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t("A little less clicking")} wide onClose={onClose}>
      <div className="shortcuts">
        {shortcutGroups().map(([title, rows]) => (
          <section key={title}>
            <h3>{title}</h3>
            {rows.map(([label, ...combos]) => (
              <div key={label}>
                <span>{label}</span>
                <span className="shortcut-keys">
                  {combos.map((combo) => (
                    <span key={combo}>
                      {combo.split(" ").map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
      <p className="modal-description">
        {t(
          "On a Mac, use ⌘ instead of Ctrl. You can also type - , 1. , [] or # at the start of a line for a list, numbered list, checklist or heading. Right-click for more options.",
        )}
      </p>
    </Modal>
  );
}
