// Turn the twelve ES modules into the twelve classic scripts index.html loads.
//
// The game ships as plain scripts, not modules: a module graph needs a server (browsers refuse
// `import` over file://), and this game is meant to run by double-clicking index.html. So each
// file keeps its contents and only loses its module syntax — `export` prefixes come off, and the
// `import … from` lines go, because classic scripts already share one global scope in load order.
//
// Usage: node tools/modular.mjs [--check]
//   --check reports what would change and writes nothing (used by the build step).

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join("game", "src");
const checkOnly = process.argv.includes("--check");

/** Strip module syntax from one file's text: `export ` prefixes off, `import` statements out. */
function toClassic(text) {
  const out = [];
  let inImport = false;
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!inImport && /^import\s/.test(trimmed)) {
      // A single-line import ends where it starts; a braces import spans until "from '…';".
      if (!/from\s+["'][^"']+["'];?$/.test(trimmed)) inImport = true;
      continue;
    }
    if (inImport) {
      if (/from\s+["'][^"']+["'];?$/.test(trimmed)) inImport = false;
      continue;
    }
    if (/^export\s*\{[^}]*\}\s*;?$/.test(trimmed)) continue;
    out.push(line.replace(/^export\s+/, ""));
  }
  return out.join("\n");
}

const files = readdirSync(SRC).filter((name) => name.endsWith(".js")).sort();
let changed = 0;
for (const name of files) {
  const path = join(SRC, name);
  const before = readFileSync(path, "utf8");
  const after = toClassic(before);
  if (after !== before) {
    changed++;
    if (!checkOnly) writeFileSync(path, after);
  }
}
console.log(`${files.length} module${files.length === 1 ? "" : "s"} read, ${changed} ${checkOnly ? "would change" : "rewritten"} to classic scripts`);
