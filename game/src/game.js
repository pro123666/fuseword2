/**
 * game.js — the state machine and the shell around the screens.
 *
 * One object owns everything that changes during a run (score, combo, clock, lives) and every
 * screen is a pure function of it. The clock is the only thing on a timer, and it only touches the
 * pill text and the game-over check, so nothing else can drift.
 */
import { E, text, classed, clock, fmt, floatText } from "./dom.js";
import { MODES, COMBO, CAMPAIGN, DAILY } from "./config.js";
import { mulberry32, dateSeed, shuffle } from "./rng.js";
import { makeRound, checkPick, revealNext, LENGTHS } from "./puzzle.js";
import {
  loadSave,
  recordRun,
  recordDaily,
  addSolves,
  addHints,
  setCampaignLevel,
  unlockBadge,
  dailyPlayed,
} from "./save.js";
import { menuScreen } from "./screen-menu.js";
import { playScreen } from "./screen-play.js";
import { resultScreen } from "./screen-result.js";
import {
  isMuted,
  setMuted,
  unlock,
  sfxSolve,
  sfxWrong,
  sfxTile,
  sfxHint,
  sfxLevel,
  sfxBadge,
  sfxTick,
  sfxOver,
} from "./audio.js";

export function createGame(root, opts = {}) {
  const save = loadSave();
  setMuted(!!save.muted);

  const state = {
    screen: "menu",
    mode: "blitz",
    seed: opts.seed || dateSeed(),
    rng: mulberry32(opts.seed || dateSeed()),
    used: new Set(),
    round: null,
    stamp: 0,
    picked: [],
    status: "idle",
    wrongAt: -1,
    toast: "",
    lastGain: 0,
    combo: 0,
    bestCombo: 0,
    score: 0,
    solved: 0,
    hints: 0,
    attempts: 0,
    level: save.campaign.level,
    stageSolved: 0,
    stageWords: MODES.campaign.wordsPerLevel,
    timeLeft: 0,
    lives: 0,
    running: false,
    hintThisRound: false,
    skippedThisRound: false,
  };

  Object.defineProperty(state, "multiplier", {
    get: () => Math.min(COMBO.max, 1 + COMBO.step * Math.max(0, state.combo - 1)),
    enumerable: true,
  });

  // ── shell ─────────────────────────────────────────────────────────────────
  const scorePill = E("span", { class: "pill" }, E("span", { class: "k", text: "score" }), E("strong", { text: "0" }));
  const timePill = E("span", { class: "pill" }, E("span", { class: "k", text: "time" }), E("strong", { text: "0:00" }));
  const livesPill = E("span", { class: "pill" }, E("span", { class: "k", text: "lives" }), E("span", { class: "lives", text: "♥♥♥" }));
  const streakLabel = E("span", { class: "k", text: "streak" });
  const streakPill = E("span", { class: "pill" }, streakLabel, E("strong", { text: "0" }));
  const muteBtn = E("button", { class: "icon-btn", title: "Sound on/off", onclick: toggleMute }, "♪");
  const homeBtn = E("button", { class: "icon-btn", title: "Back to modes", onclick: () => showMenu() }, "⌂");
  const stats = E("div", { class: "stats" }, scorePill, timePill, livesPill, streakPill, muteBtn, homeBtn);

  const stage = E("div", { class: "stage" });
  const footInfo = E("span", { text: "loading word bank…" });
  const footCase = E("span", { class: "spacer" });
  const shell = E(
    "div",
    { class: "shell" },
    E(
      "div",
      { class: "bar" },
      E(
        "div",
        { class: "brand" },
        E("h1", {}, "Fuse", E("em", { text: "Word" }), " 2"),
        E("span", { class: "tag", text: "compound word battle" }),
      ),
      stats,
    ),
    stage,
    E("div", { class: "foot" }, footInfo, footCase),
  );
  root.append(shell);

  let screen = null;

  function setScreen(next) {
    if (screen) screen.node.remove();
    screen = next;
    stage.replaceChildren(next.node);
    next.update(state);
  }

  function updateBar() {
    text(scorePill.lastChild, fmt(state.score));
    text(timePill.lastChild, clock(state.timeLeft));
    classed(timePill, "is-low", state.mode === "blitz" && state.timeLeft <= 10 && state.running);
    text(livesPill.lastChild, "♥".repeat(Math.max(0, state.lives)) + "♡".repeat(Math.max(0, MODES.blitz.lives - state.lives)));
    classed(livesPill, "is-low", state.lives <= 1);
    if (state.mode === "campaign" && state.screen !== "menu") {
      text(streakLabel, "level");
      text(streakPill.lastChild, `${state.level}/${MODES.campaign.totalLevels}`);
    } else {
      text(streakLabel, "streak");
      text(streakPill.lastChild, String(save.daily.streak));
    }
    text(muteBtn, isMuted() ? "🔇" : "♪");
    const idle = state.screen === "menu" || state.screen === "result";
    scorePill.style.display = state.screen === "menu" ? "none" : "";
    timePill.style.display = state.mode === "blitz" && !idle ? "" : "none";
    livesPill.style.display = state.mode === "blitz" && !idle ? "" : "none";
    streakPill.style.display = (state.mode === "daily" || state.mode === "campaign") && !idle ? "" : "none";
    if (state.round && state.screen === "play") {
      text(footInfo, `${MODES[state.mode].label} · ${state.round.length}-letter answers · ${save.totals.solves} fused all time`);
      text(footCase, state.mode === "campaign" ? `Level ${state.level}/100` : `seed ${state.seed}`);
    } else {
      text(footInfo, "Tap a mode to start · keyboard works everywhere");
      text(footCase, "");
    }
  }

  function toggleMute() {
    unlock();
    setMuted(!isMuted());
    save.muted = isMuted();
    try {
      localStorage.setItem("fuseword2.save.v1", JSON.stringify(save));
    } catch (err) {
      /* ignore */
    }
    updateBar();
  }

  // ── navigation ────────────────────────────────────────────────────────────
  function showMenu() {
    state.screen = "menu";
    state.running = false;
    state.round = null;
    stopClock();
    setScreen(menuScreen({ save, actions: { start: startMode } }));
    updateBar();
  }

  function startMode(modeId) {
    unlock();
    state.mode = modeId;
    state.score = 0;
    state.solved = 0;
    state.hints = 0;
    state.attempts = 0;
    state.combo = 0;
    state.bestCombo = 0;
    state.used = new Set();
    state.picked = [];
    state.status = "idle";
    state.toast = "";
    state.stamp = 0;
    state.seed = modeId === "daily" ? dateSeed() : (opts.seed || dateSeed()) + Math.floor(Math.random() * 99999);
    state.rng = mulberry32(state.seed);

    if (modeId === "blitz") {
      state.timeLeft = MODES.blitz.seconds;
      state.lives = MODES.blitz.lives;
    }
    if (modeId === "campaign") {
      state.level = Math.max(1, save.campaign.level);
      state.stageSolved = 0;
      state.stageWords = CAMPAIGN.wordsForLevel(state.level);
    }
    if (modeId === "daily" && dailyPlayed()) {
      state.toast = "Already played today — the seed changes at midnight.";
    }

    state.screen = "play";
    state.running = true;
    nextRound();
    setScreen(playScreen({ pick: pickTile, hint: useHint, clear: clearPick, skip: skipRound }));
    if (modeId === "blitz") startClock();
    updateBar();
  }

  function lettersForRound() {
    if (state.mode === "campaign") {
      const base = CAMPAIGN.lettersForLevel(state.level);
      const order = LENGTHS.filter((l) => l <= base + 1);
      return order[Math.min(order.length - 1, Math.floor(state.rng() * order.length))];
    }
    if (state.mode === "daily") {
      const order = LENGTHS;
      return order[Math.floor(state.rng() * order.length)];
    }
    // blitz ramps: first ten rounds stay short, then the tray widens
    const ramp = Math.min(LENGTHS.length - 1, Math.floor(state.solved / 4));
    return LENGTHS[Math.min(ramp, LENGTHS.length - 1)];
  }

  function nextRound() {
    state.round = makeRound(state.rng, { letters: lettersForRound(), used: state.used });
    state.stamp += 1;
    state.picked = [];
    state.status = "idle";
    state.wrongAt = -1;
    state.hintThisRound = false;
    state.skippedThisRound = false;
    state.toast = "";
    if (screen && screen.update) screen.update(state);
    updateBar();
  }

  // ── the loop ──────────────────────────────────────────────────────────────
  function pickTile(tile) {
    if (!state.running || !state.round) return;
    if (state.status === "correct") return;
    if (state.picked.length >= state.round.second.length) return;
    if (state.picked.some((t) => t.key === tile.key)) return;

    const candidate = state.picked.concat([tile]);
    const verdict = checkPick(state.round, candidate);

    if (verdict.state === "wrong") {
      state.attempts += 1;
      state.status = "wrong";
      state.wrongAt = verdict.at;
      state.toast = "That letter breaks the word — it stays in the tray";
      if (COMBO.breakOnWrong) state.combo = 0;
      sfxWrong();
      shakeStage();
      screen.update(state);
      updateBar();
      return;
    }

    state.picked = candidate;
    state.status = verdict.state === "correct" ? "correct" : "partial";
    state.wrongAt = -1;
    if (verdict.state === "correct") {
      solveRound();
    } else {
      sfxTile();
      screen.update(state);
    }
  }

  function shakeStage() {
    const card = stage.querySelector(".card");
    if (!card) return;
    card.animate(
      [{ transform: "translateX(0)" }, { transform: "translateX(-5px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }],
      { duration: 240, easing: "ease-out" },
    );
  }

  function clearPick() {
    if (!state.running || !state.round || state.status === "correct") return;
    state.picked = [];
    state.status = "idle";
    state.wrongAt = -1;
    state.toast = "";
    screen.update(state);
  }

  function useHint() {
    if (!state.running || !state.round || state.status === "correct") return;
    const reveal = revealNext(state.round);
    if (!reveal) return;
    state.hintThisRound = true;
    state.hints += 1;
    addHints(1);
    sfxHint();
    state.status = state.picked.length ? "partial" : "idle";
    state.toast = `Hint: position ${reveal.index + 1} is ${reveal.ch.toUpperCase()} · this round scores half`;
    screen.update(state);
    updateBar();
  }

  function skipRound() {
    if (!state.running || !state.round || state.status === "correct") return;
    state.status = "skipped";
    state.toast = `It was ${state.round.answer}`;
    state.combo = 0;
    state.attempts += 1;
    sfxWrong();
    if (state.mode === "blitz") {
      state.lives -= 1;
      if (state.lives <= 0) {
        updateBar();
        finishRun("out of lives");
        return;
      }
    }
    screen.update(state);
    updateBar();
    window.setTimeout(() => {
      if (state.running) advance("skip");
    }, 720);
  }

  function solveRound() {
    const round = state.round;
    state.combo = Math.max(1, state.combo + 1);
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    const spec = MODES[state.mode];
    const base = spec.basePoints + spec.pointsPerTile * (round.length - 3);
    const gain = Math.round(base * (state.hintThisRound ? 0.5 : 1) * state.multiplier);
    state.lastGain = gain;
    state.score += gain;
    state.solved += 1;
    addSolves(1);

    if (state.mode === "blitz") state.timeLeft = Math.min(spec.seconds, state.timeLeft + spec.secondsPerSolve);

    sfxSolve(state.combo);
    const slot = stage.querySelector(".slots");
    if (slot) {
      const rect = slot.getBoundingClientRect();
      const host = stage;
      floatText(host, rect.left - host.getBoundingClientRect().left + rect.width / 2 - 20, rect.top - host.getBoundingClientRect().top - 4, `+${gain}`);
    }
    checkLiveBadges();
    screen.update(state);
    updateBar();
    window.setTimeout(() => {
      if (state.running) advance("solve");
    }, 460);
  }

  function advance(kind) {
    if (state.mode === "campaign") {
      nextCampaignRound(kind);
      return;
    }
    if (state.mode === "daily" && state.solved >= DAILY.wordsPerRun) {
      finishRun("daily complete");
      return;
    }
    nextRound();
  }

  function nextCampaignRound(kind) {
    if (kind === "solve") state.stageSolved += 1;
    const index = state.stageSolved + (kind === "solve" ? 0 : 1);
    if (index >= state.stageWords) {
      const need = Math.ceil(state.stageWords * CAMPAIGN.passRatio);
      const passed = state.stageSolved >= need;
      if (!passed) {
        finishRun(`level ${state.level} failed — needed ${need} of ${state.stageWords}`);
        return;
      }
      const cleared = state.level;
      setCampaignLevel(cleared + 1, state.score);
      if (cleared === 10 || cleared === 50) unlockBadge(cleared === 10 ? "level-10" : "level-50");
      sfxLevel();
      state.level = Math.min(MODES.campaign.totalLevels, cleared + 1);
      state.stageSolved = 0;
      state.stageWords = CAMPAIGN.wordsForLevel(state.level);
      state.toast = cleared >= MODES.campaign.totalLevels ? "All 100 levels cleared" : `Level ${cleared} cleared — level ${state.level} · ${CAMPAIGN.isBoss(state.level) ? "boss word incoming" : "keep going"}`;
      if (cleared >= MODES.campaign.totalLevels) {
        finishRun("campaign complete");
        return;
      }
      nextRound();
      return;
    }
    nextRound();
  }

  function checkLiveBadges() {
    unlockBadge("first-solve");
    if (state.mode === "blitz" && state.combo >= 5) unlockBadge("combo-5");
    if (state.mode === "blitz" && state.combo >= 10) unlockBadge("combo-10");
  }

  // ── clock ─────────────────────────────────────────────────────────────────
  let ticker = null;
  let lastTick = 0;

  function startClock() {
    stopClock();
    lastTick = performance.now();
    ticker = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - lastTick) / 1000;
      lastTick = now;
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (state.running && state.timeLeft <= 5.02 && Math.floor(state.timeLeft) !== Math.floor(state.timeLeft + dt)) {
        sfxTick();
      }
      text(timePill.lastChild, clock(state.timeLeft));
      classed(timePill, "is-low", state.timeLeft <= 10);
      if (state.timeLeft <= 0 && state.running) {
        stopClock();
        finishRun("time up");
      }
    }, 100);
  }

  function stopClock() {
    if (ticker) window.clearInterval(ticker);
    ticker = null;
  }

  // ── finishing ─────────────────────────────────────────────────────────────
  function finishRun(reason) {
    if (!state.running && state.screen === "result") return;
    state.running = false;
    stopClock();

    const snapshotBefore = state.runBadges ? state.runBadges.slice() : save.badges.slice();
    let newBest = false;
    let streak = save.daily.streak;

    if (state.mode === "blitz") {
      newBest = recordRun("blitz", state.score);
      if (state.score >= 1500) unlockBadge("blitz-1500");
    } else if (state.mode === "daily") {
      const res = recordDaily(state.score, state.hints === 0);
      streak = res.streak;
      if (state.hints === 0 && state.solved >= DAILY.wordsPerRun) unlockBadge("daily-perfect");
      if (streak >= 3) unlockBadge("streak-3");
      newBest = state.score >= (save.best.daily || 0);
    } else {
      newBest = state.score >= (save.campaign.best || 0);
      setCampaignLevel(state.level, state.score);
    }

    const badgesGained = save.badges.filter((b) => !snapshotBefore.includes(b));
    if (badgesGained.length) window.setTimeout(() => sfxBadge(), 260);

    const summary = {
      mode: state.mode,
      score: state.score,
      best: state.mode === "blitz" ? save.best.blitz : state.mode === "daily" ? save.best.daily : save.campaign.best,
      bestCombo: state.bestCombo,
      solved: state.solved,
      hints: state.hints,
      accuracy: state.solved + state.attempts > 0 ? state.solved / (state.solved + state.attempts) : state.solved > 0 ? 1 : 0,
      newBest,
      badgesGained,
      streak,
      reason,
    };

    state.screen = "result";
    state.round = null;
    sfxOver();
    setScreen(
      resultScreen({
        summary,
        save,
        actions: {
          again: () => (state.mode === "daily" && dailyPlayed() ? showMenu() : startMode(state.mode)),
          menu: showMenu,
        },
      }),
    );
    updateBar();
    text(footInfo, `Run over: ${reason} · ${MODES[state.mode].label}`);
    text(footCase, `seed ${state.seed}`);
  }

  // ── keyboard ──────────────────────────────────────────────────────────────
  function handleKey(raw) {
    const key = String(raw || "");
    if (key === "Escape") {
      showMenu();
      return;
    }
    if (state.screen === "menu") {
      if (key === "1") startMode("blitz");
      else if (key === "2") startMode("campaign");
      else if (key === "3") startMode("daily");
      return;
    }
    if (state.screen === "result") {
      if (key === "Enter" || key === " ") showMenu();
      return;
    }
    if (state.screen !== "play" || !state.round || !state.running) return;

    if (key === "Backspace") {
      state.picked.pop();
      state.status = state.picked.length ? "partial" : "idle";
      state.wrongAt = -1;
      screen.update(state);
      return;
    }
    if (key === "ArrowRight") {
      skipRound();
      return;
    }
    if (key === "Enter" && state.picked.length === state.round.second.length) {
      const verdict = checkPick(state.round, state.picked);
      if (verdict.state === "correct") solveRound();
      return;
    }
    if (/^[a-z]$/i.test(key)) {
      const want = key.toLowerCase();
      const tile = state.round.tiles.find(
        (t) => t.ch === want && !state.picked.some((p) => p.key === t.key),
      );
      if (tile) pickTile(tile);
    }
  }

  // ── scripted screenshots (?shot=start|play|end) ────────────────────────────
  async function autoSolveOne() {
    const round = state.round;
    if (!round) return;
    for (const ch of round.second) {
      const tile = round.tiles.find((t) => t.ch === ch && !state.picked.some((p) => p.key === t.key));
      if (!tile) break;
      pickTile(tile);
    }
    await wait(520);
  }

  function wait(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  async function runShot(kind) {
    if (kind === "start") {
      showMenu();
      return;
    }
    startMode("blitz");
    if (kind === "play") {
      await autoSolveOne();
      await autoSolveOne();
      await autoSolveOne();
      // leave one round half-finished: a full sequence of slots and a live combo reads best
      const round = state.round;
      for (const ch of round.second.slice(0, Math.max(1, round.second.length - 1))) {
        const tile = round.tiles.find((t) => t.ch === ch && !state.picked.some((p) => p.key === t.key));
        if (tile) pickTile(tile);
      }
      state.timeLeft = 37.4;
      text(timePill.lastChild, clock(state.timeLeft));
      screen.update(state);
      return;
    }
    if (kind === "end") {
      await autoSolveOne();
      await autoSolveOne();
      await autoSolveOne();
      await autoSolveOne();
      finishRun("time up");
    }
  }

  // ── boot ──────────────────────────────────────────────────────────────────
  state.runBadges = save.badges.slice();
  const kickoff = setTimeout(() => {}, 0);
  clearTimeout(kickoff);

  if (opts.shot) {
    runShot(opts.shot);
  } else {
    showMenu();
  }
  updateBar();

  return { state, save, showMenu, startMode, handleKey, finishRun, runShot };
}


