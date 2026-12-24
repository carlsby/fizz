import { useHistory as useSharedHistory } from "@fizz/hooks";
import { useSettings } from "@/stores/settings";

/** Local history list for a tool kind, following Bloop's history settings. */
export function useHistory<T = unknown>(kind: string, limit = 50) {
  const enabled = useSettings((s) => s.historyEnabled);
  const keep = useSettings((s) => s.historyLimit);
  return useSharedHistory<T>(kind, { limit, enabled, keep });
}
