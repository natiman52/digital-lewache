import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");

function resolveSrc(specifier) {
  const relative = specifier.slice(2);
  const base = path.join(srcRoot, relative);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, "index.js"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return pathToFileURL(`${base}.js`).href;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    return {
      shortCircuit: true,
      url: resolveSrc(specifier),
    };
  }
  return nextResolve(specifier, context);
}
