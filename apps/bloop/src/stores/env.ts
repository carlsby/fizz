import { create } from "zustand";
import {
  envApi,
  errorMessage,
  type EnvironmentInfo,
  type ExecEnv,
  type TerminalProfile,
} from "@/lib/ipc";
import { useSettings } from "./settings";
import { t } from "@/i18n";

interface EnvStore {
  info: EnvironmentInfo | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** What is installed on this machine: WSL distributions, PowerShell 7, Git Bash. */
export const useEnvStore = create<EnvStore>((set) => ({
  info: null,
  loading: false,
  error: null,
  refresh: async () => {
    set({ loading: true, error: null });
    try {
      const info = await envApi.detect();
      set({ info, loading: false });
    } catch (e) {
      set({ loading: false, error: errorMessage(e) });
    }
  },
}));

/** Shells the Command Runner can run in. */
export function useAvailableEnvs(): [ExecEnv, ...ExecEnv[]] {
  const info = useEnvStore((s) => s.info);
  const list: [ExecEnv, ...ExecEnv[]] = [{ kind: "powershell" }, { kind: "cmd" }];
  for (const d of info?.distros ?? []) list.push({ kind: "wsl", distro: d.name });
  return list;
}

// ------------------------------------------------------------ terminal profiles

export const profileKey = (p: TerminalProfile) => (p.kind === "wsl" ? `wsl:${p.distro}` : p.kind);

export function profileFromKey(key: string): TerminalProfile | null {
  if (key.startsWith("wsl:")) return { kind: "wsl", distro: key.slice(4) };
  if (["powershell", "pwsh", "cmd", "gitBash"].includes(key))
    return { kind: key } as TerminalProfile;
  return null;
}

export function profileLabel(p: TerminalProfile) {
  switch (p.kind) {
    case "powershell":
      return "Windows PowerShell";
    case "pwsh":
      return "PowerShell 7";
    case "cmd":
      return t("Command Prompt");
    case "gitBash":
      return "Git Bash";
    case "wsl":
      return p.distro;
  }
}

/** Every shell that is installed, in the order VS Code lists them. */
/** Always starts with PowerShell (or pwsh) and cmd, so the list is never empty. */
export function profilesFor(info: EnvironmentInfo | null): [TerminalProfile, ...TerminalProfile[]] {
  const list: [TerminalProfile, ...TerminalProfile[]] = info?.pwshAvailable
    ? [{ kind: "pwsh" }, { kind: "powershell" }, { kind: "cmd" }]
    : [{ kind: "powershell" }, { kind: "cmd" }];
  if (info?.gitBash) list.push({ kind: "gitBash" });
  const distros = [...(info?.distros ?? [])].sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault),
  );
  for (const d of distros) list.push({ kind: "wsl", distro: d.name });
  return list;
}

export function useTerminalProfiles() {
  return profilesFor(useEnvStore((s) => s.info));
}

/** The profile new terminals use: the setting if it is still installed, else the best PowerShell. */
export function defaultProfile(): TerminalProfile {
  const profiles = profilesFor(useEnvStore.getState().info);
  const wanted = useSettings.getState().defaultTerminal;
  return profiles.find((p) => profileKey(p) === wanted) ?? profiles[0];
}
