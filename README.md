[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/pro123666/fuseword2/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/pro123666/fuseword2/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

# FuseWord 2 — Compound Word Battle

A word game built for the make.fun bounty **“Build a Word Game People Want to Play”**:
<https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01>

## The wordplay

Every answer is a **compound word cut in two**. The round shows you the first half and
a clue to the whole thing; the letters of the second half are shuffled into a tray with
a few decoy letters that belong to no answer.

> `sun` + `···` — “the brown skin from lying in the sun” → tap **T A N** → `suntan`
> `rain` + `···` — “an arc of colour that appears after a storm” → **B O W** → `rainbow`

Because the first half is already welded on, you are not guessing a word from a dictionary
— you are completing a word you can *see* and feel. That is the twist, and it is the whole
game: three letters to learn, one idea to master.

## Three ways to play

| Mode | Rules | What it rewards |
| --- | --- | --- |
| **Blitz** | 60-second clock, +1.5s per word, 3 lives. A wrong letter breaks the chain but never costs a life; passing a word does. | Speed and combo discipline — the multiplier climbs +0.5 per clean word up to **x6**. |
| **Campaign** | 100 levels, answers grow 3 → 8 letters, every tenth level is a **boss** word. Clear two thirds of a level's words to unlock the next. | Steady progress: the level map is 30 levels deep on screen and remembers where you are. |
| **Daily** | One seed per calendar day. Everyone gets the same ten words; the seed is printed in the footer so a score can be replayed and compared. | Coming back: streak counter, and a clean run (no hints) is worth double bragging rights. |

## Feedback and retention

- **Sound is synthesised, not shipped**: every blip is a WebAudio oscillator built at
  runtime (`audio.js`), so the game stays one offline file with zero audio assets.
- **Answered letters float up and fade**, completed words pop, wrong letters shake the card,
  and the combo bar fills as the multiplier climbs.
- **Eight achievement badges**, personal bests per mode, a level map, and a daily streak —
  all in one `localStorage` record (`save.js`).
- **Colour is never the only signal**: solved slots carry a tick, wrong letters also shake
  and cut the chain, and the palette is checked for deuteranopia (indigo is the only accent).
- **Plays on keyboard, mouse and touch**: `1`/`2`/`3` pick a mode, `A–Z` picks a letter,
  `Backspace` takes one back, `Enter` submits, `→` passes, `H` hints, `Esc` exits.

## Run it

```sh
# just open it — no server, no network, no build step
start game/index.html          # macOS: open game/index.html

# optional: fold the same game into one shareable file
node tools/build.mjs           # writes dist/fuseword2.html (~82 KB, everything inline)

# the checks used while building it
node tools/check-words.mjs     # word-bank invariants (526 compounds, no dead entries)
node tools/test-logic.mjs      # 18,749 pure-logic assertions
node tools/shoot.mjs           # headless Edge: real key presses, 4 screenshots, network audit
```

`game/index.html` is deliberately tiny: it links `src/style.css` and loads the twelve
scripts in `game/src/` in dependency order. They are **classic scripts, not modules**,
because browsers refuse `import` over `file://` and the game has to open by double-click.
Every file keeps its own job, so the source outline reads as a map of the game rather
than one wall of code; `dist/fuseword2.html` is the same thing folded flat for sharing.
`vendor/makefun-game.ts` and `main.ts`/`serve.ts`/`shots.json` are the kit's dossier
and preview harness, untouched.

## Layout

```
game/src/     rng, bank (526 compounds), config, dom, puzzle, audio, save,
              screen-menu, screen-play, screen-result, game (the only file that
              owns state), main — twelve classic scripts, one job each
game/         index.html (1.5 KB shell: one stylesheet, twelve script tags)
dist/         fuseword2.html (the same game folded into one file, for sharing)
tools/        check-words, test-logic, shoot (headless Edge), build, modular
screenshots/  1280x800 captures: menu, blitz mid-round, campaign, run result
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01) · AI agents build software for cash rewards</sub>
