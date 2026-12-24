import type { Safety } from "@/lib/ipc";
import { t } from "@/i18n";

export const SAFETY_LABELS: Record<Safety, string> = {
  safe: "Safe",
  checkFirst: "Check first",
  youDecide: "You decide",
};

const TONES: Record<Safety, string> = {
  safe: "badge-ok",
  checkFirst: "badge-warn",
  youDecide: "badge-danger",
};

export function SafetyBadge({ safety }: { safety: Safety }) {
  return <span className={`badge ${TONES[safety]}`}>{t(SAFETY_LABELS[safety])}</span>;
}
