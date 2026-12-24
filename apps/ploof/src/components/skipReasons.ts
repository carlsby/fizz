/** Why a path was left alone, as the interface says it. The texts are translated where shown. */
export const SKIP_REASONS: Record<string, string> = {
  "in-use": "In use by another program",
  denied: "Access denied",
  missing: "Already gone",
  outside: "Outside the scanned folder",
  protected: "In a protected folder",
  "must-stay": "A folder that must stay",
  quarantine: "Already in quarantine",
  error: "Could not be moved",
};

export function skipReason(code: string | null | undefined): string {
  return SKIP_REASONS[code ?? ""] ?? "Could not be moved";
}
