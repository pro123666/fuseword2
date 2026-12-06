/**
 * config.js — every tunable number in one place, so balance can be changed without touching logic.
 *
 * The three modes are deliberately different shapes of the same loop: Blitz punishes hesitation,
 * Campaign rewards accuracy with depth, Daily is one seeded run a day so scores are comparable.
 * Nothing here reads the DOM or the clock; game.js owns that.
 */

export const MODES = {
  blitz: {
    id: "blitz",
    label: "Blitz",
    blurb: "60 seconds, +1.5s a word, 3 lives. Combo climbs to x6.",
    seconds: 60,
    lives: 3,
    secondsPerSolve: 1.5,
    levelsPerRun: Infinity,
    basePoints: 40,
    pointsPerTile: 20,
  },
  campaign: {
    id: "campaign",
    label: "Campaign",
    blurb: "100 levels, 3 letters up to 8. Every tenth is a boss.",
    seconds: 0,
    lives: 0,
    secondsPerSolve: 0,
    wordsPerLevel: 3,
    basePoints: 60,
    pointsPerTile: 25,
    totalLevels: 100,
    bossEvery: 10,
  },
  daily: {
    id: "daily",
    label: "Daily",
    blurb: "One seed per date. Same puzzle for everyone. Streak counts.",
    seconds: 0,
    lives: 0,
    secondsPerSolve: 0,
    wordsPerRun: 10,
    basePoints: 50,
    pointsPerTile: 25,
  },
};

/** Tile count of the answer half → which level band may use it. 3 letters is level 1. */
export const DIFFICULTY_BY_LETTERS = { 3: 1, 4: 1, 5: 1, 6: 2, 7: 3, 8: 4 };

export const COMBO = {
  /** multiplier = 1 + step * (combo - 1), capped. Combo 1 → 1x, combo 8 → 4.5x at 0.5. */
  step: 0.5,
  max: 6,
  /** A wrong tile breaks the streak; a hint does not. */
  breakOnWrong: true,
};

export const CAMPAIGN = {
  /** Sixteen-level bands walk the hidden half from 3 letters up to 8 by level 81. */
  lettersForLevel(level) {
    const band = Math.floor((level - 1) / 16);
    return 3 + Math.min(5, band);
  },
  wordsForLevel(level) {
    return MODES.campaign.wordsPerLevel + (level % MODES.campaign.bossEvery === 0 ? 1 : 0);
  },
  isBoss(level) {
    return level % MODES.campaign.bossEvery === 0;
  },
  /** Passing a level needs this share of its words solved without a hint. */
  passRatio: 2 / 3,
};

export const DAILY = {
  wordsPerRun: 10,
  /** How many past days of results are kept for the streak strip. */
  historyDays: 7,
};

/** Colour-blind safe: every state also carries a glyph and a border style, never hue alone. */
export const PALETTE = {
  ink: "#12141a",
  paper: "#f4f1e8",
  panel: "#ffffff",
  line: "#d8d2c2",
  accent: "#4338ca",
  good: "#0f766e",
  bad: "#b3261e",
  warn: "#a15c00",
  muted: "#6b6455",
};

export const SAVE_KEY = "fuseword2.save.v1";

/** Achievement table: id, label, and the one-line rule the player is told up front. */
export const ACHIEVEMENTS = [
  { id: "first-solve", label: "First fuse", hint: "Solve one compound." },
  { id: "combo-5", label: "Chain x5", hint: "Reach a 5 combo in Blitz." },
  { id: "combo-10", label: "Chain x10", hint: "Reach a 10 combo in Blitz." },
  { id: "blitz-1500", label: "Fast hands", hint: "Score 1,500 in one Blitz run." },
  { id: "level-10", label: "Boss beaten", hint: "Clear level 10 of Campaign." },
  { id: "level-50", label: "Half way", hint: "Clear level 50 of Campaign." },
  { id: "daily-perfect", label: "Clean sweep", hint: "Solve all 10 words of a Daily with no hint." },
  { id: "streak-3", label: "Three in a row", hint: "Play the Daily three days running." },
];
