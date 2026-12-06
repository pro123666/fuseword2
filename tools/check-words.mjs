#!/usr/bin/env node
/**
 * check-words.mjs — the word bank's referee. Fails loudly, prints a report, exits 1 on any error.
 *
 * Rules it enforces (see game/src/bank.js for why):
 *   1. every entry is exactly [firstHalf, secondHalf, clue], lowercase a–z only
 *   2. the second half is 3–8 letters, because it is the tile count = the difficulty band
 *   3. the compound (first+second) is unique across the bank
 *   4. the clue never contains the second half and never contains the whole answer
 *      (the clue is the only help the player gets, so it must not leak the tiles)
 *   5. the clue is 12–78 characters, so it fits one line on a phone
 *   6. no entry where first and second are the same word ("woolwool")
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const wordFile = join(here, "..", "game", "src", "bank.js");
const source = readFileSync(wordFile, "utf8");

const errors = [];
const fail = (msg) => errors.push(msg);

// Pull every ["a","b","c"] row, and keep its line number for readable errors.
const rows = [];
source.split("\n").forEach((line, i) => {
  const m = line.match(/^\s*\[\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\]\s*,?\s*$/);
  if (m) rows.push({ first: m[1], second: m[2], clue: m[3], line: i + 1 });
});

if (rows.length === 0) fail("no word rows found — did the file format change?");

const seen = new Map();
const bandCount = { 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 };
const firstLetter = new Map();

for (const row of rows) {
  const where = `bank.js:${row.line} (${row.first}+${row.second})`;
  const { first, second, clue } = row;

  if (!/^[a-z]+$/.test(first)) fail(`${where} first half must be lowercase a–z`);
  if (!/^[a-z]+$/.test(second)) fail(`${where} second half must be lowercase a–z`);
  if (second.length < 3 || second.length > 8) fail(`${where} second half is ${second.length} letters, must be 3–8`);
  if (first === second) fail(`${where} halves are identical`);

  const answer = first + second;
  if (answer.length < 5) fail(`${where} compound is too short to be interesting`);
  if (seen.has(answer)) fail(`${where} duplicate compound, first used at line ${seen.get(answer)}`);
  else seen.set(answer, row.line);

  if (clue.length < 12) fail(`${where} clue is only ${clue.length} chars, too terse to be fair`);
  if (clue.length > 78) fail(`${where} clue is ${clue.length} chars, will wrap badly`);
  const lowerClue = clue.toLowerCase();
  if (lowerClue.includes(second)) fail(`${where} clue leaks the second half "${second}"`);
  if (lowerClue.includes(answer)) fail(`${where} clue leaks the whole answer "${answer}"`);
  if (!/[a-z]/i.test(clue)) fail(`${where} clue has no letters`);

  if (bandCount[second.length] !== undefined) bandCount[second.length] += 1;
  const letter = first[0];
  firstLetter.set(letter, (firstLetter.get(letter) || 0) + 1);
}

// A–Z spread: we do not need every letter, but a bank that starts with 5 letters plays samey.
const missingStarts = "abcdefghijklmnopqrstuvwxyz"
  .split("")
  .filter((c) => !firstLetter.has(c));

const total = rows.length;
const unique = seen.size;

console.log(`word bank: ${wordFile}`);
console.log(`entries: ${total}   unique compounds: ${unique}`);
console.log(
  `difficulty bands (second-half length → entries): ` +
    Object.entries(bandCount)
      .map(([k, v]) => `${k}:${v}`)
      .join("  "),
);
console.log(
  `first letters (${firstLetter.size}/26): ` +
    [...firstLetter.entries()]
      .sort()
      .map(([k, v]) => `${k.toUpperCase()}${v}`)
      .join(" "),
);
if (missingStarts.length) console.log(`no entries starting with: ${missingStarts.join(" ").toUpperCase()}`);

if (total < 400) fail(`only ${total} entries, the design calls for 400+`);

if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const e of errors) console.error("  ✗ " + e);
  process.exit(1);
}
console.log("\n✓ all word-bank invariants hold");
