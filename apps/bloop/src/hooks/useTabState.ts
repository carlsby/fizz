import { createTabState } from "@fizz/hooks";
import { useWorkspace } from "@/stores/workspace";

/**
 * State that belongs to a tab and survives tab switches and app restarts.
 * Values must be JSON-serializable.
 */
export const useTabState = createTabState(useWorkspace);
