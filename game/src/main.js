/**
 * main.js — boot: one game instance, one keyboard listener, nothing else.
 *
 * URL parameters are read here so screenshots and tests can drive the game deterministically:
 *   ?shot=start|play|end   build the exact state a reviewer should see
 *   ?seed=1234             pin the puzzle generator
 * `window.__fuse` exposes the live instance for the headless test harness; it is one reference,
 * not a second API.
 */
import { createGame } from "./game.js";

const params = new URLSearchParams(location.search);
const shot = params.get("shot");
const seedParam = params.get("seed");
const seed = seedParam ? Number(seedParam) : undefined;

const root = document.getElementById("app") || document.body;
const game = createGame(root, { shot, seed });

window.__fuse = game;

window.addEventListener("keydown", (event) => {
  const tag = (event.target && event.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === " " || event.key === "Enter" || event.key === "Backspace") event.preventDefault();
  game.handleKey(event.key);
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && game.state.running && game.state.mode === "blitz") {
    // Do not silently drain a blitz run while the tab is hidden; the player cannot see the tray.
    game.state.toast = "paused — come back to the clock";
  }
});
