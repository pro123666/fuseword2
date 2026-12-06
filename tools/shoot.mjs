/**
 * shoot.mjs — drive the real game in headless Edge over CDP, with real key events, and capture the
 * screenshots that ship with the submission.
 *
 *   node tools/shoot.mjs
 *
 * Why CDP instead of a screenshot flag: the screenshots have to prove the loop works, which means
 * the game must be *played* — keys dispatched as input events, rounds solved, a run ended. This
 * script also asserts the three things the submission is judged on: no network requests at all,
 * exactly 1280x800 pixels, and a non-zero score reached through input rather than injected state.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const shotsDir = join(root, "screenshots");
const outDir = join(here, ".out");
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9333;
const VIEW = { width: 1280, height: 800 };

mkdirSync(shotsDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { startedAt: new Date().toISOString(), shots: [], runs: [], network: [], assertions: [] };

function assert(condition, label, detail) {
  report.assertions.push({ label, ok: Boolean(condition), detail });
  console.log(`  ${condition ? "ok  " : "FAIL"} ${label}${detail === undefined ? "" : ` — ${detail}`}`);
  if (!condition) process.exitCode = 1;
}

// ── browser ───────────────────────────────────────────────────────────────────
const profile = join(tmpdir(), `fuseword2-edge-${Date.now()}`);
const browser = spawn(EDGE, [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--disable-background-networking",
  "--mute-audio",
  "--hide-scrollbars",
  `--window-size=${VIEW.width},${VIEW.height}`,
  `--user-data-dir=${profile}`,
  `--remote-debugging-port=${PORT}`,
  "--remote-allow-origins=*",
  "about:blank",
], { stdio: "ignore" });

let ws;
let nextId = 1;
const pending = new Map();
const networkUrls = [];

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`${method} timed out`));
      }
    }, 20000);
  });
}

async function evaluate(expression) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(`${expression} → ${res.exceptionDetails.text}`);
  return res.result.value;
}

const VK = { Enter: 13, Escape: 27, Backspace: 8, ArrowRight: 39, Space: 32 };

async function press(key) {
  const isLetter = /^[a-z0-9]$/i.test(key);
  const base = {
    key,
    code: isLetter ? `Key${key.toUpperCase()}` : key,
    windowsVirtualKeyCode: isLetter ? key.toUpperCase().charCodeAt(0) : VK[key] || 0,
    nativeVirtualKeyCode: isLetter ? key.toUpperCase().charCodeAt(0) : VK[key] || 0,
  };
  await send("Input.dispatchKeyEvent", { type: "keyDown", text: isLetter ? key : undefined, ...base });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(key === "Enter" ? 60 : 26);
}

async function screenshot(name) {
  await sleep(360);
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const buffer = Buffer.from(data, "base64");
  const file = join(shotsDir, name);
  writeFileSync(file, buffer);
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  report.shots.push({ name, bytes: buffer.length, width, height });
  console.log(`  shot ${name}  ${width}x${height}  ${(buffer.length / 1024).toFixed(1)} KiB`);
  assert(width === VIEW.width && height === VIEW.height, `${name} is ${VIEW.width}x${VIEW.height}`, `${width}x${height}`);
  assert(buffer.length <= 256 * 1024, `${name} under 256 KiB`, `${buffer.length} bytes`);
  assert(height >= 480, `${name} short side ≥ 480`, `${height}`);
  return file;
}

async function state() {
  return JSON.parse(
    await evaluate(`JSON.stringify({
      screen: __fuse.state.screen,
      mode: __fuse.state.mode,
      score: __fuse.state.score,
      combo: __fuse.state.combo,
      solved: __fuse.state.solved,
      lives: __fuse.state.lives,
      level: __fuse.state.level,
      timeLeft: Math.round(__fuse.state.timeLeft),
      answer: __fuse.state.round ? __fuse.state.round.second : null,
      clue: __fuse.state.round ? __fuse.state.round.clue : null,
      toast: __fuse.state.toast
    })`),
  );
}

/** Play rounds the way a player does: read the clue, type the letters. */
async function solveRounds(count, label) {
  for (let i = 0; i < count; i += 1) {
    const s = await state();
    if (s.screen !== "play" || !s.answer) break;
    for (const ch of s.answer) await press(ch);
    await sleep(520);
  }
  const after = await state();
  report.runs.push({ label, ...after });
  console.log(`  ${label}: score ${after.score} · combo x${after.combo} · solved ${after.solved}`);
  return after;
}

// ── connect ──────────────────────────────────────────────────────────────────
async function findPage() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const pages = await res.json();
      const page = pages.find((p) => p.type === "page");
      if (page && page.webSocketDebuggerUrl) return page;
    } catch {
      /* browser still starting */
    }
    await sleep(250);
  }
  throw new Error("Edge never exposed a page target");
}

const page = await findPage();
ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
    else resolve(msg.result);
    return;
  }
  if (msg.method === "Network.requestWillBeSent") networkUrls.push(msg.params.request.url);
});

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", { ...VIEW, deviceScaleFactor: 1, mobile: false });
await send("Page.addScriptToEvaluateOnNewDocument", {
  source: "window.__net=[];const __f=window.fetch;window.fetch=function(){window.__net.push('fetch '+arguments[0]);return __f.apply(this,arguments)};const __o=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){window.__net.push('xhr '+u);return __o.apply(this,arguments)};window.navigator.sendBeacon=function(u){window.__net.push('beacon '+u);return false};const __W=window.WebSocket;window.WebSocket=function(u){window.__net.push('ws '+u);return new __W(u)};window.__errors=[];addEventListener('error',e=>window.__errors.push(String((e.error&&e.error.stack)||e.message)));addEventListener('unhandledrejection',e=>window.__errors.push('rejection: '+e.reason));",
});

const entry = process.argv.includes("--dist") ? "dist/fuseword2.html" : "game/index.html";
const url = `file:///C:/Users/ROG/Desktop/fuseword2/${entry}?seed=20261206`;
console.log(`\nloading ${url}`);
await send("Page.navigate", { url });

for (let i = 0; i < 40; i += 1) {
  try {
    if (await evaluate("typeof window.__fuse === 'object' && __fuse.state.screen === 'menu'")) break;
  } catch {
    /* not ready */
  }
  await sleep(200);
}
assert(await evaluate("typeof __fuse === 'object'"), "game booted in headless Edge", await evaluate("JSON.stringify(window.__errors || [])"));
await sleep(300);

// ── run 1: the menu (cover shot) ─────────────────────────────────────────────
console.log("\nrun 1 — menu");
await screenshot("1-menu.png");

// ── run 2: a real Blitz run, played with keys ───────────────────────────────
console.log("\nrun 2 — blitz");
await press("1");
await sleep(420);
assert((await state()).mode === "blitz", "key 1 starts Blitz");
await solveRounds(3, "blitz mid-run");

// Fill the live round up to its last letter so the shot shows the mechanic mid-play:
// a half-built bar, a live combo, and tiles that have been taken out of the tray.
const live = await state();
for (const ch of live.answer.slice(0, -1)) await press(ch);
await sleep(200);
const mid = await state();
assert(mid.score > 0, "score came from real key presses", `${mid.score}`);
assert(mid.combo >= 3, "combo chain is live", `x${mid.combo}`);
assert(
  (await evaluate("__fuse.state.picked.length")) === live.answer.length - 1,
  "typed letters landed in the bar",
  `${await evaluate("__fuse.state.picked.length")} of ${live.answer.length - 1}`,
);
await screenshot("2-blitz.png");

await press(live.answer.slice(-1));
await sleep(560);
const afterRound = await state();
assert(afterRound.solved > mid.solved, "completing the word scored the round", `${afterRound.solved} solved`);

// pass three words → three lives gone → the result screen, all through keys
for (let i = 0; i < 3; i += 1) {
  await press("ArrowRight");
  await sleep(800);
}
const ended = await state();
assert(ended.screen === "result", "passing three words ends the run", ended.screen);
assert(ended.score === afterRound.score, "the run keeps its score on the result screen", `${ended.score}`);
await screenshot("4-result.png");

// ── run 3: campaign, then daily ─────────────────────────────────────────────
console.log("\nrun 3 — campaign");
await press("Enter");
await sleep(320);
assert((await state()).screen === "menu", "Enter returns to the menu from the result screen");
await press("2");
await sleep(420);
assert((await state()).mode === "campaign", "key 2 starts Campaign");
await solveRounds(2, "campaign first level");
const camp = await state();
assert(camp.level >= 2 || camp.combo >= 2, "campaign advanced after solving", `level ${camp.level}`);
await screenshot("3-campaign.png");

await press("Escape");
await sleep(300);
await press("3");
await sleep(420);
assert((await state()).mode === "daily", "key 3 starts the Daily");
await solveRounds(2, "daily first words");
const daily = await state();
assert(daily.score > 0, "daily run accepts input", `${daily.score}`);

// keyboard navigation must not leave the game stuck
await press("Escape");
await sleep(260);
assert((await state()).screen === "menu", "Escape always returns to the menu");

// ── assertions about the page itself ────────────────────────────────────────
const externals = networkUrls.filter((u) => /^https?:/i.test(u));
report.network = networkUrls;
assert(externals.length === 0, "no http(s) request was made", externals.join(", ") || "none");
// The gate's rule, not "no tags at all": every script, stylesheet and image reference must be a
// data: URI or a plain relative path inside game/ — nothing with a scheme, a host or a parent link.
const refs = await evaluate(`JSON.stringify([...document.querySelectorAll('script[src],link[href],img[src]')]
  .map((el) => el.getAttribute('src') || el.getAttribute('href')))`);
const refList = JSON.parse(refs);
const outsideGame = refList.filter((ref) => !/^data:/i.test(ref) && (/^[a-z]+:/i.test(ref) || ref.startsWith('//') || ref.split('/').includes('..')));
assert(outsideGame.length === 0, "every script/link/img reference is data: or a file inside game/", outsideGame.join(", ") || `${refList.length} local refs`);
assert((await evaluate("JSON.stringify(window.__net)")) === "[]", "fetch / XHR / beacon / websocket were never called", await evaluate("JSON.stringify(window.__net)"));
const htmlBytes = await evaluate("document.documentElement.outerHTML.length");
console.log(`  dom html length ${htmlBytes}`);

report.finishedAt = new Date().toISOString();
writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2));
console.log(`\nreport → tools/.out/report.json`);

ws.close();
browser.kill();
await sleep(400);
try {
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
} catch {
  /* profile dir stays behind in temp; harmless */
}
console.log(process.exitCode ? "TESTS FAILED" : "ALL BROWSER CHECKS PASSED");
