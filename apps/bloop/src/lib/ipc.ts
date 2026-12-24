/**
 * Typed wrappers around the Rust commands in src-tauri. Keep in sync with the
 * `#[tauri::command]` signatures and serde shapes on the Rust side.
 */
import { Channel, invoke } from "@tauri-apps/api/core";

export type ExecEnv = { kind: "powershell" } | { kind: "cmd" } | { kind: "wsl"; distro: string };

export interface AppError {
  kind:
    | "invalid"
    | "notFound"
    | "permission"
    | "network"
    | "timeout"
    | "unsupported"
    | "io"
    | "db"
    | "other";
  message: string;
}

export function isAppError(e: unknown): e is AppError {
  return typeof e === "object" && e !== null && "kind" in e && "message" in e;
}

export function errorMessage(e: unknown): string {
  if (isAppError(e)) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

const call = <T>(cmd: string, args?: Record<string, unknown>) => invoke<T>(cmd, args);

// ---------------------------------------------------------------- environments
export interface WslDistro {
  name: string;
  isDefault: boolean;
  version: number | null;
  basePath: string | null;
}
export interface EnvironmentInfo {
  wslInstalled: boolean;
  distros: WslDistro[];
  detectionMethod: string;
  detectionError: string | null;
  pwshAvailable: boolean;
  gitBash: string | null;
}

export const envApi = {
  detect: () => call<EnvironmentInfo>("env_detect"),
};

// ------------------------------------------------------------------- processes
export type ProcessSpec =
  | { type: "program"; env: ExecEnv; program: string; args: string[]; cwd?: string | null }
  | { type: "shell"; env: ExecEnv; command: string; cwd?: string | null };

export type ProcessEvent =
  | { event: "started"; id: number; pid: number | null; command: string; envLabel: string }
  | { event: "stdout"; line: string }
  | { event: "stderr"; line: string }
  | { event: "exit"; code: number | null; durationMs: number; cancelled: boolean };

export interface CaptureResult {
  command: string;
  envLabel: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
}

export const processApi = {
  spawn: (spec: ProcessSpec, onEvent: (e: ProcessEvent) => void) => {
    const channel = new Channel<ProcessEvent>();
    channel.onmessage = onEvent;
    return call<number>("process_spawn", { spec, onEvent: channel });
  },
  kill: (id: number) => call<boolean>("process_kill", { id }),
  run: (spec: ProcessSpec, timeoutMs?: number) =>
    call<CaptureResult>("process_run", { spec, timeoutMs }),
};

/** A shell the terminal panel can start (like VS Code terminal profiles). */
export type TerminalProfile =
  | { kind: "powershell" }
  | { kind: "pwsh" }
  | { kind: "cmd" }
  | { kind: "gitBash" }
  | { kind: "wsl"; distro: string };

export type PtyEvent = { event: "data"; data: string } | { event: "exit"; code: number | null };

export const ptyApi = {
  spawn: (
    profile: TerminalProfile,
    cols: number,
    rows: number,
    cwd: string | null,
    onEvent: (e: PtyEvent) => void,
  ) => {
    const channel = new Channel<PtyEvent>();
    channel.onmessage = onEvent;
    return call<number>("pty_spawn", { profile, cols, rows, cwd, onEvent: channel });
  },
  write: (id: number, data: string) => call<void>("pty_write", { id, data }),
  resize: (id: number, cols: number, rows: number) => call<void>("pty_resize", { id, cols, rows }),
  kill: (id: number) => call<void>("pty_kill", { id }),
};

// ------------------------------------------------------------------------- dns
export interface ResolverSpec {
  label: string;
  servers: string[];
  port?: number | null;
  protocol?: "udp" | "tcp" | null;
}
export interface DnsRecord {
  name: string;
  recordType: string;
  ttl: number;
  data: string;
}
export interface DnsResult {
  queryName: string;
  recordType: string;
  method: string;
  environment: string;
  resolver: string;
  servers: string[];
  durationMs: number;
  status: string;
  records: DnsRecord[];
  raw: string;
  error: string | null;
}
export interface DnsCliResult {
  method: string;
  environment: string;
  command: string;
  raw: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  parsed: boolean;
  records: DnsRecord[];
  error: string | null;
}

export const dnsApi = {
  query: (name: string, recordType: string, resolver: ResolverSpec, timeoutMs?: number) =>
    call<DnsResult>("dns_query", { query: { name, recordType, resolver, timeoutMs } }),
  cli: (method: string, env: ExecEnv, name: string, recordType: string, server?: string | null) =>
    call<DnsCliResult>("dns_cli_query", { query: { method, env, name, recordType, server } }),
};

// --------------------------------------------------------------------- network
export interface WhoisHop {
  server: string;
  response: string;
}
export interface LanDevice {
  ip: string;
  mac: string | null;
  hostname: string | null;
  latencyMs: number | null;
  isSelf: boolean;
  isGateway: boolean;
  randomizedMac: boolean;
  repliedToPing: boolean;
  /** Name the device announced (mDNS / UPnP). */
  name: string | null;
  model: string | null;
  manufacturer: string | null;
  /** Maker of the network card, from the MAC address. */
  vendor: string | null;
  kind:
    "router" | "computer" | "phone" | "tv" | "speaker" | "printer" | "console" | "iot" | "unknown";
  services: string[];
}
export interface LanScan {
  interface: string;
  address: string;
  network: string;
  gateway: string | null;
  scanned: number;
  truncated: boolean;
  durationMs: number;
  devices: LanDevice[];
}
export interface PublicIp {
  ipv4: string | null;
  ipv6: string | null;
  ipv4Error: string | null;
  ipv6Error: string | null;
  trace: Record<string, string>;
  sources: string[];
}

export const netApi = {
  whois: (query: string) => call<WhoisHop[]>("whois_lookup", { query }),
  publicIp: () => call<PublicIp>("public_ip_lookup"),
  lanScan: () => call<LanScan>("lan_scan"),
};

// ------------------------------------------------------------------ persistence
export interface HistoryEntry<T = unknown> {
  id: number;
  kind: string;
  title: string;
  payload: T;
  createdAt: number;
}
export interface Snippet {
  id?: number | null;
  title: string;
  language: string;
  content: string;
  tags: string;
  createdAt?: number;
  updatedAt?: number;
}
export interface SavedCommand {
  id?: number | null;
  name: string;
  command: string;
  env: ExecEnv | null;
  description: string;
  cwd: string | null;
  createdAt?: number;
  updatedAt?: number;
}
export interface ExportBundle {
  app: string;
  format: number;
  exportedAt: number;
  kv: [string, string][];
  snippets: Snippet[];
  commands: SavedCommand[];
}

export const dbApi = {
  kvGet: (key: string) => call<string | null>("kv_get", { key }),
  kvSet: (key: string, value: string) => call<void>("kv_set", { key, value }),
  kvRemove: (key: string) => call<void>("kv_remove", { key }),
  historyAdd: (kind: string, title: string, payload: unknown, keep?: number) =>
    call<number>("history_add", { kind, title, payload, keep }),
  historyList: <T = unknown>(kind?: string, limit?: number) =>
    call<HistoryEntry<T>[]>("history_list", { kind, limit }),
  historyDelete: (id: number) => call<void>("history_delete", { id }),
  historyClear: (kind?: string) => call<number>("history_clear", { kind }),
  historyStats: () => call<[string, number][]>("history_stats"),
  snippetsList: () => call<Snippet[]>("snippets_list"),
  snippetsSave: (snippet: Snippet) => call<number>("snippets_save", { snippet }),
  snippetsDelete: (id: number) => call<void>("snippets_delete", { id }),
  commandsList: () => call<SavedCommand[]>("commands_list"),
  commandsSave: (command: SavedCommand) => call<number>("commands_save", { command }),
  commandsDelete: (id: number) => call<void>("commands_delete", { id }),
  exportData: (includeWorkspace: boolean) =>
    call<ExportBundle>("data_export", { includeWorkspace }),
  importData: (bundle: ExportBundle) => call<void>("data_import", { bundle }),
  reset: () => call<void>("data_reset"),
};

// ------------------------------------------------------------------------ tools
export interface AppInfo {
  version: string;
  os: string;
  arch: string;
  dataDir: string;
  hostname: string;
}

export const toolsApi = {
  readText: (path: string) => call<string>("file_read_text", { path }),
  writeText: (path: string, content: string) => call<void>("file_write_text", { path, content }),
  appInfo: () => call<AppInfo>("app_info"),
  openDataDir: () => call<void>("open_data_dir"),
  terminalFontHint: () => call<string | null>("terminal_font_hint"),
};
