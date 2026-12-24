/**
 * Runs the Tauri CLI for one app, or builds every app.
 *
 *   npm run dev -- bloop        Start Bloop in development mode
 *   npm run build -- bloop      Build Bloop's installer
 *   npm run build:all           Build every app's installer, one after another
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const appsDir = join(root, "apps");

/** Apps are the folders in `apps/` that have a Tauri backend. */
export function listApps(dir: string = appsDir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "src-tauri")))
    .map((entry) => entry.name)
    .sort();
}

function tauri(app: string, command: "dev" | "build"): number {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npm, ["run", "tauri", "-w", `apps/${app}`, "--", command], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return result.status ?? 1;
}

function main(argv: string[]): number {
  const [command, app] = argv;
  const apps = listApps();

  if (command === "build:all") {
    if (apps.length === 0) {
      console.log("No apps in apps/ yet.");
      return 0;
    }
    for (const name of apps) {
      const status = tauri(name, "build");
      if (status !== 0) return status;
    }
    return 0;
  }

  if (command !== "dev" && command !== "build") {
    console.error("Usage: tsx scripts/app.ts <dev|build|build:all> [app]");
    return 2;
  }
  if (app === undefined || !apps.includes(app)) {
    const known = apps.length > 0 ? apps.join(", ") : "none yet";
    console.error(`Name an app: npm run ${command} -- <app>. Apps: ${known}.`);
    return 2;
  }
  return tauri(app, command);
}

if (import.meta.filename === process.argv[1]) {
  process.exit(main(process.argv.slice(2)));
}
