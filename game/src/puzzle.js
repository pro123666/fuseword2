/**
 * puzzle.js — turns the word bank into a playable round: which compound, which tiles, what counts
 * as correct. No DOM, no timing, no audio; this module is pure so the node self-test can hammer it.
 *
 * A round shows the first half of a compound, its clue, and a tray of letter tiles: the real
 * letters of the hidden half plus decoys. The player assembles the hidden half. Decoys are drawn
 * from letters that are NOT in the answer, so a tray never has two tiles that both work.
 */
import { WORDS } from "./bank.js";
import { pick, pickMany, shuffle } from "./rng.js";

/** Letters weighted the way they actually appear in English, so decoys feel plausible. */
const DECOY_ALPHABET = "eeeeeetttttaaaaaooooiiinnnssshhrrddllccuummppffggwwyybbvvkkxjqz";

/** How many decoys a tray gets: small trays for 3-letter answers, wide ones for 8-letter answers. */
export function decoyCount(answerLength) {
  if (answerLength <= 3) return 2;
  if (answerLength <= 5) return 3;
  if (answerLength <= 6) return 4;
  return 5;
}

/** Index by the length of the hidden half, which is what the level bands key off. */
export const BY_LENGTH = (() => {
  const map = new Map();
  for (const [first, second, clue] of WORDS) {
    const row = { first, second, clue, answer: first + second, length: second.length };
    if (!map.has(row.length)) map.set(row.length, []);
    map.get(row.length).push(row);
  }
  return map;
})();

export const LENGTHS = [...BY_LENGTH.keys()].sort((a, b) => a - b);

/** Every compound whose hidden half has exactly `letters` letters. */
export function wordsWithLetters(letters) {
  return BY_LENGTH.get(letters) || [];
}

/**
 * Build one round.
 * @param {() => number} rng seeded generator
 * @param {object} opts { letters: number, used: Set<string> } — `letters` pins the band,
 *        `used` stops a run from repeating a compound it already served.
 */
export function makeRound(rng, opts = {}) {
  const letters = clampLetters(opts.letters);
  const used = opts.used || new Set();
  let pool = wordsWithLetters(letters).filter((w) => !used.has(w.answer));
  if (pool.length === 0) pool = wordsWithLetters(letters);
  const word = pick(rng, pool);
  used.add(word.answer);

  const decoys = [];
  const banned = new Set(word.second.split(""));
  let guard = 0;
  while (decoys.length < decoyCount(word.second.length) && guard < 200) {
    guard += 1;
    const ch = DECOY_ALPHABET[Math.floor(rng() * DECOY_ALPHABET.length)];
    if (banned.has(ch)) continue;
    banned.add(ch);
    decoys.push({ ch, decoy: true, key: `d${decoys.length}` });
  }

  const real = word.second.split("").map((ch, i) => ({ ch, decoy: false, key: `r${i}` }));
  const tiles = shuffle(rng, real.concat(decoys));

  return {
    first: word.first,
    second: word.second,
    clue: word.clue,
    answer: word.answer,
    length: word.second.length,
    tiles,
    hintAt: 0,
  };
}

function clampLetters(letters) {
  const wanted = Number(letters) || 4;
  if (BY_LENGTH.has(wanted)) return wanted;
  return LENGTHS.reduce((best, l) => (Math.abs(l - wanted) < Math.abs(best - wanted) ? l : best), LENGTHS[0]);
}

/**
 * Check a picked sequence against the round. Returns
 *   { state: "correct" } | { state: "partial" } | { state: "wrong", at: index }
 * "partial" = right so far but not finished, which is the only feedback a forgiving game needs.
 */
export function checkPick(round, picked) {
  const target = round.second;
  const sofar = picked.map((t) => t.ch).join("");
  if (sofar.length > target.length) return { state: "wrong", at: target.length };
  if (!target.startsWith(sofar)) {
    let at = 0;
    while (at < sofar.length && sofar[at] === target[at]) at += 1;
    return { state: "wrong", at };
  }
  if (sofar.length === target.length) return { state: "correct" };
  return { state: "partial" };
}

/** Revealing the next letter is the hint: it costs nothing in Campaign/Daily, a life in Blitz. */
export function revealNext(round) {
  if (round.hintAt >= round.second.length) return null;
  const ch = round.second[round.hintAt];
  round.hintAt += 1;
  return { index: round.hintAt - 1, ch };
}

/** A run of rounds for a mode: pure, seeded, repeatable. */
export function buildRun(rng, count, lettersFor, used = new Set()) {
  const rounds = [];
  for (let i = 0; i < count; i += 1) {
    rounds.push(makeRound(rng, { letters: lettersFor(i), used }));
  }
  return rounds;
}

export { pickMany };
