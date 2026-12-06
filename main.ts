// FuseWord 2 — Compound Word Battle: the make.fun entrypoint.
//
// The deliverable is this directory's game/: plain static files a desktop browser opens offline
// (game/index.html plus its ES modules — no library, no network request). This program hands the
// entry in: it stages game/ and screenshots/ beside the output and writes dossier.json, the
// summary the judge reads, through the vendored make.fun library.
//
// Run it outside the grader with MAKEFUN_OUTPUT_DIR standing in for /output:
//   MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with `node serve.ts`, then http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const projectDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The four caps the scorer measures: the dossier's own text budget, the screenshot count and
// weight, and the size of the game tree it reads. A fifth (a path's length) is not ours to tune.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// 1. Stage the entry where the dossier builder expects it: <output>/game and <output>/screenshots.
mkdirSync(outputDir, { recursive: true });
cpSync(join(projectDir, 'game'), join(outputDir, 'game'), { recursive: true });
const shots = join(projectDir, 'screenshots');
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(shots)) cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });

// 2. Build dossier.json. buildDossier stops at the first thing it refuses, so on a refusal we add
//    what we can measure ourselves: which part of the entry is over its cap and by how much.
try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, CAPS));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(refusal(error.message));
  process.exitCode = 1;
}

/** The refusal buildDossier raised, with the sizes we can still measure beside it. */
function refusal(reason: string): string {
  const lines = [`main.ts: no dossier.json written — the scorer would refuse this entry:`, `  ${reason}`];
  const measured = measure(join(outputDir, 'game'), join(outputDir, 'screenshots'));
  lines.push(...measured.map((line) => `  measured: ${line}`));
  return lines.join('\n');
}

/** The numbers a refusal is usually about: the game tree's weight, and each screenshot's bytes. */
function measure(gameDir: string, shotsDir: string): string[] {
  const out: string[] = [];
  if (existsSync(gameDir)) {
    const bytes = treeBytes(gameDir);
    out.push(`game/ totals ${bytes.toLocaleString('en-US')} bytes (cap ${CAPS.game_max_bytes?.toLocaleString('en-US') ?? 'n/a'})`);
  }
  if (existsSync(shotsDir)) {
    for (const name of screenshotNames(shotsDir)) {
      out.push(`screenshots/${name} is ${statSync(join(shotsDir, name)).size.toLocaleString('en-US')} bytes (cap ${CAPS.screenshots?.max_bytes?.toLocaleString('en-US') ?? 'n/a'})`);
    }
  }
  return out;
}

/** Every file's bytes under a directory, recursively. */
function treeBytes(dir: string): number {
  let total = 0;
  for (const entry of listDir(dir)) {
    const path = join(dir, entry);
    const info = statSync(path);
    total += info.isDirectory() ? treeBytes(path) : info.size;
  }
  return total;
}

/** The names in a directory, sorted, so a report reads the same way twice. */
function listDir(dir: string): string[] {
  return readdirSync(dir).sort();
}

/** The screenshots the dossier builder reads: plain files, without a leading dot, in name order. */
function screenshotNames(dir: string): string[] {
  return listDir(dir)
    .filter((name) => !name.startsWith('.'))
    .filter((name) => statSync(join(dir, name)).isFile());
}
