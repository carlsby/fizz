/**
 * Runs an npm script in every workspace that defines it, and succeeds when
 * there are none. `npm run <script> --workspaces --if-present` fails with
 * "No workspaces found" on an empty repository.
 *
 *   tsx scripts/workspaces.ts typecheck
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");

interface PackageJson {
  name?: string;
  scripts?: Record<string, string>;
}

/** Workspace folders (`apps/*`, `packages/*`) whose package.json has `script`. */
export function workspacesWithScript(script: string, base: string = root): string[] {
  const found: string[] = [];
  for (const group of ["apps", "packages"]) {
    const dir = join(base, group);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const manifest = join(dir, entry.name, "package.json");
      if (!entry.isDirectory() || !existsSync(manifest)) continue;
      const pkg = JSON.parse(readFileSync(manifest, "utf8")) as PackageJson;
      if (pkg.scripts?.[script] !== undefined) found.push(`${group}/${entry.name}`);
    }
  }
  return found.sort();
}

function main(argv: string[]): number {
  const [script] = argv;
  if (script === undefined) {
    console.error("Usage: tsx scripts/workspaces.ts <script>");
    return 2;
  }
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  for (const workspace of workspacesWithScript(script)) {
    const result = spawnSync(npm, ["run", script, "-w", workspace], {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

if (import.meta.filename === process.argv[1]) {
  process.exit(main(process.argv.slice(2)));
}
