import { readFile, readdir, mkdir, writeFile, copyFile } from "node:fs/promises";
import { resolve, basename, join } from "node:path";
import { convertLegacy } from "../src/legacy.js";
const source = resolve(process.argv[2]);
const destination = resolve(process.argv[3] || "backups");
await mkdir(join(destination, "original"), { recursive: true });
const files = {};
for (const name of await readdir(source)) {
  if (!name.endsWith(".db")) continue;
  files[name] = await readFile(join(source, name), "utf8");
  await copyFile(join(source, name), join(destination, "original", basename(name)));
}
const data = convertLegacy(files);
await writeFile(join(destination, "noot-import.json"), JSON.stringify(data, null, 2));
console.log(
  JSON.stringify({
    folders: data.folders.length,
    notes: data.notes.length,
    output: join(destination, "noot-import.json"),
  }),
);
