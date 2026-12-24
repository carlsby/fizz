import { Modal } from "../Modal";

// Each group is a title and its rows; a row is a label and one or more key combinations.
const shortcutGroups: [string, [string, ...string[]][]][] = [
  [
    "Appen",
    [
      ["Ny anteckning", "Ctrl N"],
      ["Sök i aktuell vy", "Ctrl K"],
      ["Spara direkt", "Ctrl S"],
      ["Stäng dialog eller meny", "Esc"],
    ],
  ],
  [
    "Text",
    [
      ["Fetstil", "Ctrl B"],
      ["Kursiv", "Ctrl I"],
      ["Understruken", "Ctrl U"],
      ["Genomstruken", "Ctrl Shift X"],
      ["Rensa formatering", "Ctrl Mellanslag"],
    ],
  ],
  [
    "Stycken",
    [
      ["Rubrik 1, 2 eller 3", "Ctrl 1", "Ctrl 2", "Ctrl 3"],
      ["Brödtext", "Ctrl 0"],
      ["Numrerad lista", "Ctrl Shift 7"],
      ["Punktlista", "Ctrl Shift 8"],
      ["Checklista", "Ctrl Shift 9"],
      ["Bocka av punkt", "Ctrl Enter"],
      ["Ändra indrag i lista", "Tab", "Shift Tab"],
    ],
  ],
  [
    "Redigering",
    [
      ["Ångra", "Ctrl Z"],
      ["Gör om", "Ctrl Y"],
      ["Lägg till eller redigera länk", "Ctrl L"],
      ["Öppna länk", "Ctrl Klick"],
      ["Klistra in utan format", "Ctrl Shift V"],
    ],
  ],
];

/** Lists Noot's keyboard shortcuts. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Lite mindre klickande" wide onClose={onClose}>
      <div className="shortcuts">
        {shortcutGroups.map(([title, rows]) => (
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
        På Mac använder du ⌘ i stället för Ctrl. Du kan också skriva - , 1. , [] eller # i början av
        en rad för lista, numrerad lista, checklista eller rubrik. Högerklicka för fler val.
      </p>
    </Modal>
  );
}
