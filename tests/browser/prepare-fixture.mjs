import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const root = resolve(".codex/browser-consumer");
await rm(root, { recursive: true, force: true });
// Install like `shadcn add oneko-skins`: oneko first, then the coats and their loader map over it.
for (const name of ["oneko", "oneko-skins"]) {
  const registry = JSON.parse(await readFile(`public/r/${name}.json`, "utf8"));
  for (const file of registry.files) {
    const destination = resolve(root, file.target ?? file.path);
    if (!destination.startsWith(`${root}/`)) throw new Error("Invalid registry file target");
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, file.content);
  }
}
