/**
 * screen-play.js — the round screen: prompt card on top, letter tray below.
 *
 * Built once per round and then patched, because rebuilding the tray on every keystroke would make
 * tiles flicker and lose :active feedback. update() only touches text, classes and disabled flags.
 */
import { E, text, classed, fmt } from "./dom.js";

export function playScreen(actions) {
  const known = E("span", { class: "known" });
  const gap = E("span", { class: "gap" });
  const clue = E("div", { class: "clue" });
  const wordline = E("div", { class: "wordline" }, known, gap);
  const comboFill = E("div", { class: "fill" });
  const comboX = E("span", { class: "x", text: "x1.0" });
  const comboLabel = E("span", { text: "combo" });
  const combo = E("div", { class: "combo" }, comboLabel, E("div", { class: "track" }, comboFill), comboX);

  const slots = E("div", { class: "slots" });
  const tray = E("div", { class: "tray" });
  const toastGlyph = E("span", { class: "glyph", text: "✓" });
  const toastText = E("span");
  const toast = E("div", { class: "toast" }, toastGlyph, toastText);

  const hintBtn = E("button", { class: "btn", onclick: () => actions.hint() }, "Hint");
  const clearBtn = E("button", { class: "btn ghost", onclick: () => actions.clear() }, "Clear");
  const skipBtn = E("button", { class: "btn ghost", onclick: () => actions.skip() }, "Reveal answer");
  const controls = E("div", { class: "controls" }, hintBtn, clearBtn, skipBtn, toast);

  const promptCard = E("div", { class: "card prompt" }, wordline, clue, combo);
  const playCard = E("div", { class: "card play" }, slots, tray, controls);
  const node = E("div", { class: "stage-enter play-wrap", style: { display: "grid", gap: "12px" } }, promptCard, playCard);

  let roundKey = null;
  let slotNodes = [];
  let tileNodes = new Map();
  let lastStatus = "";

  function buildRound(state) {
    const round = state.round;
    roundKey = round.answer + state.stamp;
    text(known, round.first);
    text(clue, "");
    clue.append(
      E("b", { text: "Clue: " }),
      round.clue,
      E("span", { class: "count", text: `${round.length} letters` }),
    );

    slots.replaceChildren();
    slotNodes = [];
    for (let i = 0; i < round.second.length; i += 1) {
      const node = E("div", { class: "slot" });
      slotNodes.push(node);
      slots.append(node);
    }

    tray.replaceChildren();
    tileNodes = new Map();
    for (const tile of round.tiles) {
      const btn = E(
        "button",
        {
          class: "tile",
          text: tile.ch.toUpperCase(),
          "aria-label": `letter ${tile.ch}`,
          onclick: () => actions.pick(tile),
        },
      );
      tileNodes.set(tile.key, btn);
      tray.append(btn);
    }
  }

  function update(state) {
    const round = state.round;
    if (!round) return; // a screen can be painted once before the first round exists
    if (roundKey !== round.answer + state.stamp) buildRound(state);

    // assembled letters, and what is left to fill
    const picked = state.picked;
    for (let i = 0; i < slotNodes.length; i += 1) {
      const node = slotNodes[i];
      const ch = i < picked.length ? picked[i].ch : i < round.hintAt ? round.second[i] : "";
      text(node, ch ? ch.toUpperCase() : "");
      classed(node, "filled", !!ch && i < picked.length);
      classed(node, "hinted", !!ch && i >= picked.length);
      classed(node, "good", state.status === "correct");
      classed(node, "bad", state.status === "wrong" && state.wrongAt === i);
    }

    // the same letters echoed into the word line, so the answer reads as one word
    gap.replaceChildren();
    for (let i = 0; i < round.second.length; i += 1) {
      const ch = i < picked.length ? picked[i].ch : i < round.hintAt ? round.second[i] : "·";
      gap.append(E("span", { class: i < picked.length ? "filled" : "rest", text: ch.toUpperCase() }));
    }

    const spent = new Set(picked.map((t) => t.key));
    for (const [key, node] of tileNodes) node.disabled = spent.has(key);

    const mult = state.multiplier;
    comboFill.style.width = `${Math.min(100, (state.combo / 10) * 100)}%`;
    text(comboX, `x${mult.toFixed(1)}`);
    text(comboLabel, state.combo > 1 ? `combo ${state.combo}` : "combo");
    hintBtn.disabled = round.hintAt >= round.second.length;

    if (state.status !== lastStatus) {
      lastStatus = state.status;
      if (state.status === "correct") {
        toast.className = "toast";
        text(toastGlyph, "✓");
        text(toastText, `${round.answer} · +${fmt(state.lastGain)}`);
      } else if (state.status === "wrong") {
        toast.className = "toast bad";
        text(toastGlyph, "✕");
        text(toastText, state.toast || "Not that letter — try again");
      } else if (state.status === "skipped") {
        toast.className = "toast bad";
        text(toastGlyph, "→");
        text(toastText, `Revealed: ${round.answer}`);
      } else {
        toast.className = "toast";
        text(toastGlyph, "·");
        text(toastText, state.toast || "Tap the letters in order");
      }
    }
  }

  return { node, update };
}
