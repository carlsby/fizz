import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const isCargo = args[0] === "--cargo";
let command, commandArgs;
if (process.platform === "win32") {
  command = "powershell.exe";
  commandArgs = [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    resolve(root, "scripts/windows-dev.ps1"),
    ...args,
  ];
} else {
  command = isCargo ? "cargo" : process.execPath;
  commandArgs = isCargo
    ? args.slice(1)
    : [resolve(root, "node_modules/@tauri-apps/cli/tauri.js"), ...args];
}
const child = spawn(command, commandArgs, { cwd: root, stdio: "inherit" });
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
