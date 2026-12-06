/**
 * test-logic.mjs — node self-test for everything that does not need a browser.
 *
 *   node tools/test-logic.mjs
 *
 * Covers: word-bank invariants, round construction (solvable, unambiguous, no duplicate tiles),
 * checkPick verdicts, hint reveal order, campaign band mapping, seeded determinism, and whether
 * the configured scoring can actually reach the badge thresholds.
 */
import { WORDS } from "../game/src/bank.js";
import { MODES, COMBO, CAMPAIGN } from "../game/src/config.js";
import {
  makeRound,
  checkPick,
  revealNext,
  wordsWithLetters,
  BY_LENGTH,
  LENGTHS,
  decoyCount,
} from "../game/src/puzzle.js";
import { mulberry32, dateSeed } from "../game/src/rng.js";

let checks = 0;
let failures = 0;

function ok(condition, label) {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.error(`  FAIL  ${label}`);
  }
}

function eq(actual, expected, label) {
  ok(actual === expected, `${label} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function section(name) {
  console.log(`\n${name}`);
}

// ── 1. word bank ───────────────────────────────────────────────────────────────
section("word bank");
ok(WORDS.length >= 400, `at least 400 compounds (got ${WORDS.length})`);
{
  const seen = new Set();
  let clueLeaks = 0;
  let badShape = 0;
  for (const row of WORDS) {
    if (!Array.isArray(row) || row.length !== 3) {
      badShape += 1;
      continue;
    }
    const [first, second, clue] = row;
    if (!/^[a-z]{1,8}$/.test(first) || !/^[a-z]{3,8}$/.test(second) || typeof clue !== "string") badShape += 1;
    if (first === second) badShape += 1;
    const answer = first + second;
    if (seen.has(answer)) badShape += 1;
    seen.add(answer);
    const lower = clue.toLowerCase();
    if (lower.includes(second) || lower.includes(answer)) clueLeaks += 1;
    if (clue.length < 12 || clue.length > 78) badShape += 1;
  }
  eq(badShape, 0, "every row is [first, second, clue] and unique");
  eq(clueLeaks, 0, "no clue spells out the hidden half or the answer");
  eq(seen.size, WORDS.length, "no duplicate compound");
  const bands = LENGTHS.map((l) => `${l}:${BY_LENGTH.get(l).length}`).join(" ");
  console.log(`  bands ${bands}`);
  for (const letters of [3, 4, 5, 6, 7, 8]) {
    ok(wordsWithLetters(letters).length > 0, `band ${letters} is playable`);
  }
}

// ── 2. round construction ──────────────────────────────────────────────────────
section("round construction");
{
  let solvable = 0;
  let ambiguous = 0;
  let duplicateKeys = 0;
  let decoyCollisions = 0;
  let total = 0;

  for (let seed = 1; seed <= 240; seed += 1) {
    const rng = mulberry32(seed);
    const used = new Set();
    for (const letters of [3, 4, 5, 6, 7, 8]) {
      const round = makeRound(rng, { letters, used });
      total += 1;

      // the real tiles, read back in their original order, must rebuild the hidden half
      const rebuilt = round.tiles
        .filter((t) => !t.decoy)
        .map((t) => ({ key: t.key, ch: t.ch }))
        .sort((a, b) => Number(a.key.slice(1)) - Number(b.key.slice(1)))
        .map((t) => t.ch)
        .join("");
      if (rebuilt !== round.second) ambiguous += 1;

      // exactly one way to succeed: decoys never duplicate a letter the answer needs
      const needed = new Set(round.second.split(""));
      if (round.tiles.some((t) => t.decoy && needed.has(t.ch))) decoyCollisions += 1;

      const keys = new Set(round.tiles.map((t) => t.key));
      if (keys.size !== round.tiles.length) duplicateKeys += 1;

      if (round.tiles.length === round.second.length + decoyCount(round.second.length)) solvable += 1;

      // a full correct pick verifies, every proper prefix is partial, a bad letter is wrong
      const reals = round.tiles
        .filter((t) => !t.decoy)
        .sort((a, b) => Number(a.key.slice(1)) - Number(b.key.slice(1)));
      eq(checkPick(round, reals).state, "correct", `seed ${seed}/${letters}: full pick correct`);
      for (let i = 1; i < reals.length; i += 1) {
        const verdict = checkPick(round, reals.slice(0, i));
        checkPickPartial(verdict, `seed ${seed}/${letters}: prefix ${i} partial`);
      }
      const wrongTile = round.tiles.find((t) => t.decoy);
      const verdict = checkPick(round, [wrongTile]);
      ok(verdict.state === "wrong", `seed ${seed}/${letters}: decoy-first is wrong`);

      // hints walk the answer in order, then stop
      const hinted = revealNext(round);
      eq(hinted.ch, round.second[0], `seed ${seed}/${letters}: first hint is letter 1`);
      for (let i = 1; i < round.second.length; i += 1) {
        eq(revealNext(round).ch, round.second[i], `seed ${seed}/${letters}: hint ${i + 1}`);
      }
      eq(revealNext(round), null, `seed ${seed}/${letters}: hints run out`);
    }
  }
  eq(ambiguous, 0, `${total} rounds rebuild their answer from tiles`);
  eq(decoyCollisions, 0, "no decoy duplicates a needed letter");
  eq(duplicateKeys, 0, "tile keys are unique");
  eq(solvable, total, "tile count = answer length + decoys");
}

function checkPickPartial(verdict, label) {
  ok(verdict.state === "partial", `${label} — got ${verdict.state}`);
}

// ── 3. campaign curve ──────────────────────────────────────────────────────────
section("campaign curve");
{
  eq(CAMPAIGN.lettersForLevel(1), 3, "level 1 starts at 3 letters");
  eq(CAMPAIGN.lettersForLevel(100), 8, "level 100 ends at 8 letters");
  let monotonic = true;
  for (let level = 2; level <= 100; level += 1) {
    if (CAMPAIGN.lettersForLevel(level) < CAMPAIGN.lettersForLevel(level - 1)) monotonic = false;
  }
  ok(monotonic, "difficulty never goes backwards");
  ok(CAMPAIGN.isBoss(10) && CAMPAIGN.isBoss(20) && !CAMPAIGN.isBoss(11), "boss every 10th level");
  eq(CAMPAIGN.wordsForLevel(10), MODES.campaign.wordsPerLevel + 1, "boss levels serve one extra word");
  eq(CAMPAIGN.wordsForLevel(9), MODES.campaign.wordsPerLevel, "normal levels serve the base count");
  ok(CAMPAIGN.passRatio > 0 && CAMPAIGN.passRatio < 1, "pass ratio is a real threshold");
  // every level band must have words, or a level would have nothing to serve
  let empty = 0;
  for (let level = 1; level <= 100; level += 1) {
    const band = CAMPAIGN.lettersForLevel(level);
    if (wordsWithLetters(band).length === 0) empty += 1;
  }
  eq(empty, 0, "no level points at an empty band");
  // an 8-letter band is thin: 12 rounds in a row must still produce words after `used` dries up
  const rng = mulberry32(7);
  const used = new Set();
  let produced = 0;
  for (let i = 0; i < 12; i += 1) {
    if (makeRound(rng, { letters: 8, used })) produced += 1;
  }
  eq(produced, 12, "thin bands recycle instead of returning nothing");
}

// ── 4. determinism ────────────────────────────────────────────────────────────
section("determinism");
{
  const runA = [];
  const runB = [];
  const rngA = mulberry32(dateSeed(new Date(2026, 11, 6)));
  const rngB = mulberry32(dateSeed(new Date(2026, 11, 6)));
  for (let i = 0; i < 10; i += 1) {
    runA.push(makeRound(rngA, { letters: 4 }).answer);
    runB.push(makeRound(rngB, { letters: 4 }).answer);
  }
  ok(JSON.stringify(runA) === JSON.stringify(runB), "same seed replays the same rounds");

  const other = [];
  const rngC = mulberry32(dateSeed(new Date(2026, 11, 7)));
  for (let i = 0; i < 10; i += 1) other.push(makeRound(rngC, { letters: 4 }).answer);
  ok(JSON.stringify(runA) !== JSON.stringify(other), "a different date serves a different daily");
  ok(dateSeed(new Date(2026, 11, 6)) !== dateSeed(new Date(2026, 11, 7)), "date seeds differ");
}

// ── 5. scoring reaches its own badges ─────────────────────────────────────────
section("scoring");
{
  const spec = MODES.blitz;
  let score = 0;
  let combo = 0;
  for (let i = 0; i < 10; i += 1) {
    combo += 1;
    const multiplier = Math.min(COMBO.max, 1 + COMBO.step * combo);
    const base = spec.basePoints + spec.pointsPerTile * (4 - 3);
    score += Math.round(base * multiplier);
  }
  ok(score >= 1500, `10 clean solves at 4 letters reach the 1500 badge (got ${score})`);
  console.log(`  blitz: 10 solves without a break = ${score} points`);
  ok(MODES.campaign.basePoints > MODES.blitz.basePoints, "campaign pays more per word than blitz");
  ok(MODES.daily.wordsPerRun === 10, "daily is a fixed 10-word run");
}

// ── report ────────────────────────────────────────────────────────────────────
console.log(`\n${failures === 0 ? "PASS" : "FAIL"} — ${checks} checks, ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
