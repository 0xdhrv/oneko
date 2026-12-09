import {
  readdirSync,
  readFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  symlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import ts from "typescript";
import { dirname, resolve, join, posix } from "node:path";
import { expect, it } from "vitest";
import registry from "../../registry.json";
import generated from "../../public/r/oneko.json";
import { deriveClassicItem } from "../../scripts/build-registry.mjs";
import { loaderModule, skinRegistryFiles } from "../../scripts/skin-sheets.mjs";
import { DEFAULT_ONEKO_PLAYGROUND_STATE, SETTING_RANGES } from "./playground-defaults";
import { createOnekoUsage } from "./usage";
import { getBundledSkinSource } from "../bundled-skins";
import { ONEKO_SKINS } from "./skins";

type RegistryItem = typeof generated;
type RegistryFile = RegistryItem["files"][number];
const LOADERS_TARGET = "lib/oneko/skin-sheet-loaders.ts";
const sheetIds = readdirSync("lib/oneko/skin-sheets")
  .map((file) => file.replace(/\.json$/, ""))
  .sort();

/** What each install command writes: oneko-skins pulls in oneko first, then replaces its loaders. */
const installs = {
  oneko: ["oneko"],
  "oneko-skins": ["oneko", "oneko-skins"],
} as const;
type Install = keyof typeof installs;
const installNames = Object.keys(installs) as Install[];

function readItem(name: string): RegistryItem {
  return JSON.parse(readFileSync(resolve(`public/r/${name}.json`), "utf8"));
}

const targetOf = (file: RegistryFile) => file.target ?? file.path;

function install(name: Install): RegistryFile[] {
  // shadcn installs dependencies first and keeps the last file written to each target.
  const files = new Map<string, RegistryFile>();
  for (const item of installs[name])
    for (const file of readItem(item).files) files.set(targetOf(file), file);
  return [...files.values()];
}

function compileExamples(files: RegistryFile[], examples: string[]): string[] {
  const destination = mkdtempSync(join(tmpdir(), "oneko-registry-"));
  try {
    // Reuse package types, but exclude site source so omitted registry files fail compilation.
    symlinkSync(resolve("node_modules"), join(destination, "node_modules"), "dir");
    for (const file of files) {
      const target = resolve(destination, targetOf(file));
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }
    const rootNames = examples.map((source, index) => {
      const target = join(destination, `example-${index}.tsx`);
      writeFileSync(target, source);
      return target;
    });
    const program = ts.createProgram(rootNames, {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      jsx: ts.JsxEmit.ReactJSX,
      strict: true,
      skipLibCheck: true,
      esModuleInterop: true,
      resolveJsonModule: true,
      noEmit: true,
      paths: { "@/*": [join(destination, "*")] },
      types: ["react", "react-dom"],
      typeRoots: [resolve("node_modules/@types")],
    });
    return ts
      .getPreEmitDiagnostics(program)
      .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
  } finally {
    rmSync(destination, { recursive: true, force: true });
  }
}

it.each(installNames)("installing %s ships the complete component dependency closure", (name) => {
  const files = new Map(install(name).map((file) => [targetOf(file), file.content]));
  const visited = new Set<string>();
  const visit = (path: string) => {
    if (visited.has(path)) return;
    visited.add(path);
    const content = files.get(path);
    expect(content, `Registry is missing ${path}`).toBeDefined();
    if (path.endsWith(".json")) return;
    for (const { fileName: specifier } of ts.preProcessFile(content!, true, true).importedFiles) {
      if (!specifier.startsWith("@/") && !specifier.startsWith(".")) {
        expect(specifier, "Consumers should need only React, not site dependencies").toBe("react");
        continue;
      }
      const base = specifier.startsWith("@/")
        ? specifier.slice(2)
        : posix.normalize(posix.join(posix.dirname(path), specifier));
      const dependency = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((candidate) =>
        files.has(candidate),
      );
      expect(dependency, `Missing dependency ${specifier} from ${path}`).toBeDefined();
      visit(dependency!);
    }
  };
  visit("components/oneko.tsx");
  const sheets = [...visited].filter((path) => path.startsWith("lib/oneko/skin-sheets/"));
  expect(sheets).toHaveLength(name === "oneko" ? 0 : sheetIds.length);
});

it.each(["oneko", "oneko-skins"])("%s publishes current sources", (name) => {
  const item = readItem(name);
  const manifest = registry.items.find((entry) => entry.name === name)!;
  expect(item.files.map((file) => file.path).sort()).toEqual(
    manifest.files.map((file) => file.path).sort(),
  );
  for (const file of item.files) {
    const source = readFileSync(resolve(file.path), "utf8");
    expect(file.content, `Rebuild the registry: ${file.path} is stale`).toBe(source);
  }
});

it("keeps every coat but classic out of the base item", () => {
  const base = readItem("oneko");
  expect(JSON.stringify(base).match(/data:image\/png/g)).toHaveLength(1);
  expect(base.files.find((file) => targetOf(file) === LOADERS_TARGET)?.content).toBe(
    loaderModule([]),
  );
});

it("ships every other coat and the full loader map in oneko-skins, on top of oneko", () => {
  const skins = readItem("oneko-skins");
  expect(skins.files.map(({ path, type, target }) => ({ path, type, target }))).toEqual(
    skinRegistryFiles(sheetIds),
  );
  expect(skins.registryDependencies).toEqual([`${registry.homepage}/r/oneko.json`]);
  const loaders = install("oneko-skins").find((file) => targetOf(file) === LOADERS_TARGET);
  expect(loaders?.content).toBe(readFileSync(resolve(LOADERS_TARGET), "utf8"));
});

it("keeps oneko-classic as the same installation as oneko under its old URL", () => {
  const index = JSON.parse(readFileSync(resolve("public/r/registry.json"), "utf8"));
  expect(index.items.map((item: { name: string }) => item.name)).toEqual([
    "oneko",
    "oneko-skins",
    "oneko-classic",
  ]);
  const base = readItem("oneko");
  const classic = readItem("oneko-classic");
  expect(classic).toEqual(deriveClassicItem(base));
  expect(classic.files).toEqual(base.files);
});

it.each(installNames)(
  "installing %s compiles isolated studio exports and custom sprites",
  (name) => {
    const configured = {
      ...DEFAULT_ONEKO_PLAYGROUND_STATE,
      ...Object.fromEntries(Object.entries(SETTING_RANGES).map(([key, [, max]]) => [key, max])),
      ...Object.fromEntries(
        Object.entries(DEFAULT_ONEKO_PLAYGROUND_STATE)
          .filter(([, value]) => typeof value === "boolean")
          .map(([key, value]) => [key, !value]),
      ),
      spriteSrc: getBundledSkinSource("calico"),
      spriteName: "my-cat.png",
      bubbleText: 'Hello "friend"\nTreat time!',
    };
    const examples = [
      createOnekoUsage(configured),
      createOnekoUsage({
        ...configured,
        spriteSrc: "/my-cat.png",
        bubbleText: "One thought",
      }),
      `import Oneko from "@/components/oneko";
     const thoughts = ["Hello", "Treats?"] as const;
     export default function Example() { return <><Oneko /><Oneko spriteSrc="/cat.png" bubbleText={thoughts} /></>; }`,
    ];
    expect(compileExamples(install(name), examples)).toEqual([]);
  },
  30_000,
);

it.each(installNames)(
  "installing %s exposes exactly its available skin types and catalog",
  (name) => {
    const skins = name === "oneko-skins" ? ONEKO_SKINS.map(({ id }) => id) : ["classic"];
    const unavailableSkinCheck =
      name === "oneko"
        ? `// @ts-expect-error The base installation does not bundle calico.
         const unavailable = <Oneko skin="calico" />;`
        : "";
    const example = `import Oneko, { type OnekoSkin } from "@/components/oneko";
    import { ONEKO_SKINS } from "@/lib/oneko/skins";
    const skins = ${JSON.stringify(skins)} as const satisfies readonly OnekoSkin[];
    const available: (typeof skins)[number] = ONEKO_SKINS[0].id;
    ${unavailableSkinCheck}
    export default function Example() { return skins.map(skin => <Oneko key={skin} skin={skin} />); }`;
    expect(compileExamples(install(name), [example])).toEqual([]);
  },
  30_000,
);
