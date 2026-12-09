import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));

/**
 * Measure an install, keeping React/framework cost outside both bundles. Items are written in
 * order, so a later item's file replaces an earlier one at the same target, as with shadcn.
 */
async function measure(...names) {
  const destination = mkdtempSync(join(tmpdir(), "oneko-bundle-"));
  try {
    for (const name of names) {
      const item = JSON.parse(readFileSync(resolve(root, `public/r/${name}.json`), "utf8"));
      for (const file of item.files) {
        const target = resolve(destination, file.target ?? file.path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, file.content);
      }
    }
    const entry = join(destination, "consumer.ts");
    writeFileSync(entry, 'export { default } from "./components/oneko";\n');
    const result = await build({
      configFile: false,
      root: destination,
      logLevel: "error",
      esbuild: { jsx: "automatic" },
      resolve: { alias: { "@": destination } },
      build: {
        write: false,
        target: "es2022",
        minify: "esbuild",
        sourcemap: false,
        rollupOptions: {
          input: entry,
          external: (id) => id === "react" || id.startsWith("react/"),
          preserveEntrySignatures: "strict",
          output: {
            format: "es",
            entryFileNames: "oneko.js",
          },
        },
      },
    });
    const outputs = Array.isArray(result) ? result : [result];
    const chunks = outputs
      .flatMap((output) => output.output)
      .filter((file) => file.type === "chunk");
    const size = (files) => ({
      rawBytes: files.reduce((sum, file) => sum + Buffer.byteLength(file.code), 0),
      gzipBytes: files.reduce((sum, file) => sum + gzipSync(file.code).length, 0),
    });
    // Initial cost is what every page pays; each other coat is an on-demand chunk of its own.
    const onDemand = chunks.filter((file) => !file.isEntry);
    return {
      install: names.join(" + "),
      ...size(chunks.filter((file) => file.isEntry)),
      onDemand: size(onDemand),
      largestOnDemand: size(onDemand.toSorted((a, b) => b.code.length - a.code.length).slice(0, 1)),
    };
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
}

console.log(
  JSON.stringify(
    {
      tool: "Vite production build, esbuild minification, ES2022",
      externals: ["react", "react/*"],
      base: await measure("oneko"),
      withSkins: await measure("oneko", "oneko-skins"),
    },
    null,
    2,
  ),
);
