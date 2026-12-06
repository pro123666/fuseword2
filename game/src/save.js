/**
 * save.js — one localStorage record, migrated forward, never stored in more than one key.
 *
 * What is kept is exactly what a returning player needs: best scores, campaign progress, the
 * daily streak and which badges are earned. Everything else is rebuilt at boot, so a corrupted or
 * half-written save can only ever cost a score, never a crash.
 */
import { SAVE_KEY } from "./config.js";
import { dateKey, daysBetween } from "./rng.js";

const BLANK = {
  version: 1,
  best: { blitz: 0, daily: 0 },
  campaign: { level: 1, best: 0 },
  daily: { lastDate: "", streak: 0, history: {}, played: {} },
  badges: [],
  totals: { solves: 0, runs: 0, hints: 0 },
  muted: false,
};

let cache = null;

export function blankSave() {
  return JSON.parse(JSON.stringify(BLANK));
}

export function loadSave() {
  if (cache) return cache;
  let parsed = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) parsed = JSON.parse(raw);
  } catch (err) {
    parsed = null;
  }
  cache = merge(blankSave(), parsed);
  return cache;
}

/** Shallow-per-section merge that ignores junk types, so a hand-edited save cannot break boot. */
function merge(base, incoming) {
  if (!incoming || typeof incoming !== "object") return base;
  for (const key of Object.keys(base)) {
    const value = incoming[key];
    if (value === undefined || value === null) continue;
    if (Array.isArray(base[key])) {
      if (Array.isArray(value)) base[key] = value.filter((v) => typeof v === "string");
      continue;
    }
    if (typeof base[key] === "object") {
      if (typeof value === "object" && !Array.isArray(value)) base[key] = merge(base[key], value);
      continue;
    }
    if (typeof value === typeof base[key]) base[key] = value;
  }
  return base;
}

function commit() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(cache));
  } catch (err) {
    /* private mode or a full quota: the run still finishes, it just will not be remembered */
  }
  return cache;
}

export function patch(mutator) {
  const save = loadSave();
  mutator(save);
  return commit();
}

/** Returns true when this run is a new personal best for the mode. */
export function recordRun(mode, score) {
  let improved = false;
  patch((save) => {
    save.totals.runs += 1;
    if (mode === "blitz" || mode === "daily") {
      if (score > (save.best[mode] || 0)) {
        save.best[mode] = score;
        improved = true;
      }
    }
  });
  return improved;
}

export function addSolves(count) {
  patch((save) => {
    save.totals.solves += count;
  });
}

export function addHints(count) {
  patch((save) => {
    save.totals.hints += count;
  });
}

export function setCampaignLevel(level, bestStageScore) {
  patch((save) => {
    save.campaign.level = Math.max(save.campaign.level, level);
    save.campaign.best = Math.max(save.campaign.best, bestStageScore || 0);
  });
}

/**
 * Daily bookkeeping. Returns { streak, firstToday } — firstToday is false when the player already
 * played today, which the UI uses to show "come back tomorrow" instead of a second attempt.
 */
export function recordDaily(score, clean, today = dateKey()) {
  const save = loadSave();
  const firstToday = !save.daily.played[today];
  if (!firstToday) return { streak: save.daily.streak, firstToday: false };

  let streak = 1;
  if (save.daily.lastDate) {
    const gap = daysBetween(save.daily.lastDate, today);
    streak = gap === 1 ? save.daily.streak + 1 : 1;
  }
  patch((s) => {
    s.daily.played[today] = { score, clean };
    s.daily.lastDate = today;
    s.daily.streak = streak;
    s.daily.history[today] = score;
    if (score > (s.best.daily || 0)) s.best.daily = score;
    const keys = Object.keys(s.daily.history).sort();
    while (keys.length > 30) {
      delete s.daily.history[keys.shift()];
    }
  });
  return { streak, firstToday: true };
}

export function dailyPlayed(today = dateKey()) {
  const save = loadSave();
  return !!save.daily.played[today];
}

/** Awards one badge; returns true only the first time, so callers can fire the badge sound once. */
export function unlockBadge(id) {
  const save = loadSave();
  if (save.badges.includes(id)) return false;
  patch((s) => {
    s.badges.push(id);
  });
  return true;
}

export function badges() {
  return loadSave().badges.slice();
}
