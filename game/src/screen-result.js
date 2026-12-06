/**
 * screen-result.js — the end of a run, and the screen the third screenshot shows.
 *
 * It has to do three jobs at once: prove what happened (score, best combo, accuracy), tell the
 * player what they earned (badges, new best), and make the next action obvious (again / menu /
 * tomorrow's daily). Nothing here is animated on a timer, so a screenshot taken at any moment is
 * readable.
 */
import { E, fmt } from "./dom.js";
import { ACHIEVEMENTS } from "./config.js";

export function resultScreen({ summary, save, actions }) {
  const { mode, score, best, bestCombo, solved, hints, accuracy, newBest, badgesGained, streak } = summary;

  const stat = (k, v) =>
    E("div", { class: "stat" }, E("div", { class: "k", text: k }), E("div", { class: "v", text: v }));

  const againLabel =
    mode === "daily" ? "One run a day — come back tomorrow" : mode === "campaign" ? "Next level" : "Run it again";

  const badgeStrip = ACHIEVEMENTS.map((a) => {
    const on = save.badges.includes(a.id);
    const fresh = badgesGained.includes(a.id);
    return E("span", {
      class: on ? "badge on" : "badge",
      text: `${on ? "★ " : "☆ "}${a.label}${fresh ? " · new" : ""}`,
      title: a.hint,
    });
  });

  const node = E(
    "div",
    { class: "card result stage-enter" },
    E(
      "div",
      { class: "score" },
      E("small", { text: `${mode} run · ${newBest ? "new personal best" : "personal best " + fmt(best)}` }),
      fmt(score),
    ),
    E(
      "div",
      { class: "grid2" },
      stat("Solved", `${solved}`),
      stat("Best combo", `x${bestCombo}`),
      stat("Accuracy", `${Math.round(accuracy * 100)}%`),
      stat("Hints used", `${hints}`),
      stat("Personal best", fmt(best)),
      ...(mode === "daily" ? [stat("Daily streak", `${streak} day${streak === 1 ? "" : "s"}`)] : []),
    ),
    E("div", { class: "badges" }, ...badgeStrip),
    E(
      "div",
      { class: "controls" },
      E("button", { class: "btn primary", onclick: () => actions.again() }, againLabel),
      E("button", { class: "btn", onclick: () => actions.menu() }, "Back to modes"),
    ),
  );

  return { node, update() {} };
}
