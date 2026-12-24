import { open, save } from "@tauri-apps/plugin-dialog";
import { errorMessage, toolsApi } from "./ipc";
import { toast } from "@/stores/toast";
import { t } from "@/i18n";

/** Asks for a file and returns its text, or null if cancelled. */
export async function importTextFile(
  filters: { name: string; extensions: string[] }[],
): Promise<{ path: string; text: string } | null> {
  const path = await open({
    multiple: false,
    directory: false,
    filters: [...filters, { name: "All files", extensions: ["*"] }],
  });
  if (!path || Array.isArray(path)) return null;
  try {
    return { path, text: await toolsApi.readText(path) };
  } catch (e) {
    toast.error(errorMessage(e));
    return null;
  }
}

export async function exportTextFile(
  content: string,
  defaultPath: string,
  filters: { name: string; extensions: string[] }[],
) {
  const path = await save({ defaultPath, filters });
  if (!path) return false;
  try {
    await toolsApi.writeText(path, content);
    toast.ok(t("Saved {file}", { file: path.split(/[\\/]/).pop() ?? "" }));
    return true;
  } catch (e) {
    toast.error(errorMessage(e));
    return false;
  }
}

export async function pickFile(): Promise<string | null> {
  const path = await open({ multiple: false, directory: false });
  return !path || Array.isArray(path) ? null : path;
}

export async function pickFolder(): Promise<string | null> {
  const path = await open({ multiple: false, directory: true });
  return !path || Array.isArray(path) ? null : path;
}
