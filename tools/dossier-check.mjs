// Dossier rehearsal: run the kit's own buildDossier over game/ + screenshots/ and report
// exactly what the judge will be able to read (text bytes, truncation, counts).
import { mkdirSync, writeFileSync, readFileSync, rmSync, cpSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "../vendor/makefun-game.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..");
const out = join(here, ".out", "dossier-rehearsal");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(repo, "game"), join(out, "game"), { recursive: true });
cpSync(join(repo, "screenshots"), join(out, "screenshots"), { recursive: true });

const bytes = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});

const dossier = JSON.parse(Buffer.from(bytes).toString("utf8"));
writeFileSync(join(here, ".out", "dossier.json"), bytes);

const text = dossier.text ?? "";
const textBytes = Buffer.byteLength(text, "utf8");
const truncated = /not shown$|left out\.?$/m.test(text) || text.includes("left out");
console.log("dossier.json bytes      :", bytes.length, `(${(bytes.length / 1024).toFixed(1)} KiB)`);
console.log("text (what judge reads) :", textBytes, `(${(textBytes / 1024).toFixed(1)} KiB) of 160.0 KiB cap`);
console.log("truncated?              :", truncated);
const missing = text.match(/\d+ whole files? and \d+ bytes of source[^\n]*/);
console.log("truncation line         :", missing ? missing[0] : "(none)");

// which sources actually made it in, in dossier order
const headers = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
console.log("sections                :", headers.join(" | "));
const files = [...text.matchAll(/^### (.+?) — (\d+) lines, (\d+) bytes$/gm)].map((m) => `${m[1]} (${m[3]}B)`);
console.log("source files in text    :");
for (const f of files) console.log("   ", f);
console.log("screenshots in dossier  :", (dossier.screenshots ?? []).length,
  (dossier.screenshots ?? []).map((s) => `${s.name}:${s.bytes}`).join(" "));
