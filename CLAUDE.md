# Protonic

A browser idle game with minigames. You are a proton. You discover the Standard Model and its constants, build a detector, survive CERN's funding problems, and finally produce HH → bbττ and get recognised by CMS. A Christmas fun project, meant to be hosted on GitHub Pages.

## What the game should be

Decided with the owner. Keep to these unless they say otherwise.

- **Idle with minigames.** Data collection runs by itself; the player acts through bump hunts, shopping, Council meetings and incidents.
- **Length.** Most visitors stay 5–10 minutes, so the opening must be quick and show progress. A full playthrough should be about 30 minutes.
- **Audience.** Fun without knowing physics, funnier if you do. Explain with a joke, not a lecture.
- **Look.** Dark, neon, like a CMS event display.
- **The analysis unlocks the detector.** Publishing a result is what makes the Council allow the next upgrade. The detector starts tiny and grows in a sensible order. The first machine is a linear accelerator.
- **Must include** the FCC and CERN's constant funding trouble.
- **Tech.** Plain HTML, CSS and ES modules. No build step, framework, dependencies or CDN. It must work on GitHub Pages under a subpath, so keep all URLs relative.

## Commands

```bash
npm start          # serves on http://localhost:8137 (python3 http.server; ES modules do not load from file://)
npm run playtest   # a bot plays the full game 9 times and prints pacing
node tools/playtest.mjs 40 0.35   # runs, skill (1 = perfect, 0.35 = clumsy)
node tools/playtest.mjs 30 0.6 0 1  # fourth number: chance of chasing the wrong theories
node --check js/main.js           # syntax check; there is no test suite or linter
```

`?speed=10` runs the game faster and exposes `window.protonic = { s, G }` (live state and the sim module), which is the way to jump to a late stage. For example:

```js
const { s, G } = window.protonic;
s.stage = 3; s.parts.ecal = 3; s.parts.trigger = 2; G.startAnalysis(s, 'higgs');
```

This changes the real save in localStorage. Reset it afterwards with Log → Start over.

## Files

| File | Role |
| --- | --- |
| `js/data.js` | All content: machines, parts, tools, analyses, particles, constants, Council questions, budget trouble, incidents, news. Most changes belong here. |
| `js/sim.js` | All rules. No DOM, because the playtest bot runs it in Node. |
| `js/scene.js` | Tiny 3D engine for the 2D canvas: camera, shaded solids, and `rings`, which draws concentric pieces back to front. |
| `js/detector.js` | Event display canvas, a cutaway in perspective. `targetScene`/`targetEvents` for Linac and PS, `colliderScene`/`colliderEvents` from the SPS on. The scene is drawn once and cached until a part, the stage or the size changes; events are drawn on top every frame. Also `fitCanvas`, the HiDPI helper. |
| `js/plot.js` | Bump-hunt canvas: data with fit on top, data − background below. |
| `js/reveal.js` | The burst canvas behind a discovery. |
| `js/main.js` | UI, dialogs, saving, loops. |
| `tools/playtest.mjs` | The pacing bot. |

State is one plain JSON object (`newState()` in `sim.js`). The UI calls sim functions (`buy`, `claim`, `startAnalysis`, …) that change it, and the sim announces events on `bus` (`discovery`, `evidence`, `retraction`, `stage`, `change`, …). `main.js` ticks the sim every 100 ms with `setInterval` and draws the detector with `requestAnimationFrame`. An open dialog pauses the sim.

The sidebar and alerts are rebuilt from HTML strings only when the string changes, with delegated click handlers. Do not put values that change every tick into those strings, or buttons will be replaced while someone is clicking them.

## Rules of the game

- **Progress path:** proton → quarks, π⁰, K⁰ₛ, J/ψ (PS) → Υ, gluon, W, Z (SPS) → Z→ττ, top, CKM, H→γγ (LHC Run 1) → H→ττ, H→bb (Run 2/3) → HH evidence (HL-LHC) → HH discovery (FCC).
- **Gating:** `DISCOVERIES[].stage` and `.needs` say what an analysis requires. `PARTS[].reqs[i]`, `STAGES[].req` and `TOOLS[].req` say which discoveries unlock a purchase. Together they form a graph: check that a change creates no cycle.
- **Theories:** a discovery with a `theory` is not just started. Its place in `TREE` opens, the player pays for predictions, then designs an experiment: beam, layers to read out, what to look for. The right layers are the keys of `needs`, the rest is `theory.good`. A slightly wrong beam is slow, any other mistake is hopeless. Each hint in `predicts` sits next to its choice and must be enough to make it: the owner found the first version too hard. At 12% of the dataset the shift report points at one mistake, and fixing it is free. Never show a theory's `needs` to the player: they are the puzzle. Quarks, pion, kaon, charm, W, top, Higgs and HH work this way; the rest start with one click, so that designing does not become a chore. From the LHC on, the beam choice is how crowded the collisions are (`BEAMS`).
- **Wrong theories** live in `DEAD_ENDS`, not `DISCOVERIES`, so they never count towards winning. They must look like any other theory until a good experiment has a full dataset and no bump. One of them has a `fluke`: a bump that is there for the first part of the dataset and then fades. `exclude()` then rules one out and opens the next excuse. Paths may be long, nothing may depend on them, and the detector parts they need must be useful elsewhere.
- **Bump hunt:** signal and background counts are Poisson-sampled into 40 bins. Significance is (observed − expected background) / √(expected background) inside the window. `snr` is S/√B in the peak at nominal resolution, `secs` is the time to collect the full dataset on the minimum machine without upgrades. A better detector narrows the peak (`resolution()`). The cut trades signal for background, with its optimum near 0.37.
- **Claiming:** ≥ 5σ is a discovery. 3–5σ pays 25% of the reward, once. Below 3σ is a retraction and costs 15% of funds.
- **Secrets:** no text may name a particle before it is discovered; HH → bbττ is the exception, because it is the stated goal. Get names through `describe()` and `partName()` in `sim.js`, never from `d.name` or `d.channel` directly. `code`, `see`, `xlabel`, `hint`, clues and wrong answers are shown before the reveal. Analyses can be done in different orders within a stage, so these must not name a neighbour either.
- **Guessing:** a discovery with `guess` first asks what it is. `options[0]` is right and pays 20% extra; wrong is free.
- **HH is special:** `cap: { hl: 1 }` ends the HL-LHC dataset, and that stage can only ever give evidence. That evidence unlocks the FCC (`reqEvidence`), where `boost` raises the signal and the dataset starts again. `reprocess()` redraws an unlucky capped dataset, because otherwise the player could be stuck below 3σ forever. Do not remove it.
- **Money** is in MCHF. Running costs grow with beam intensity, and `BUDGET` events (cuts, price spikes, levies on unspent money) regularly push income negative. At zero the beam goes to standby: 25% speed and 30% running costs, until `restartCost()` is saved up. Cheap standby is what guarantees that nobody gets permanently stuck, so keep it. Grant proposals always pay something, but `patience` makes repeated ones pay less, so that clicking fast is not a strategy.

## When changing things

- **Costs, times, rewards, gating or `sim.js`:** run `npm run playtest`. Every run must finish. The bot takes about 25 minutes at skill 0.6, about 10 more if it chases every wrong theory, and runs out of money about 4 times. `node tools/playtest.mjs 40 0.6 8` also mashes the grant button 8 times a second; that should save only a minute or two. It reads instantly, so a person takes longer; nobody has measured it. Watch the printed timeline for long gaps.
- **New analysis:** add it to `DISCOVERIES` with a `hero`, and `code` and `see` if it should be secret, add its decay to `SIGNATURE` in `detector.js`, and make sure its `particles` and `constants` ids exist.
- **New detector part:** add it to `PARTS`, and draw it in `barrel` or `endcap` (collider), and in `targetScene` too if it can be bought before the SPS. There is no depth buffer: pieces passed to one `rings` call must not overlap in radius, and calls must go from the far end of the beam to the near end.
- **State shape:** old saves are merged over `newState()`, and so is `next`, so new top-level fields and timers are safe. A new part is not, because `parts` is replaced as a whole. For that or any other incompatible change, raise `v` in `newState()` and the check in `load()`; old saves are then dropped.
- **UI:** look at it at about 1280×800 and at 375 px wide. Below 900 px everything stacks and alerts are pinned to the bottom. Keep keyboard control of the plot (arrow keys, shift to resize) and `prefers-reduced-motion`.
- If you cannot open a browser in this session, say so rather than claiming the UI was checked.

## Writing

- Dry, short, slightly weary humour. The jokes are about physics life, committees and money. Poke fun at institutions, not at real people or named countries.
- Real history must be true: the weasel (2016), the baguette (2009), the navy brass in the HCAL and the Oops-Leon all happened. Do not invent facts and present them as real.
- Masses and constants are real, rounded from the PDG. Yields, costs and times are made up. Known simplifications are listed in the README; add new ones there.
- Write `bb` and `tt` without overbars. The combining character renders out of place.

## Status and ideas

Playable from start to finish. The start, the ending and the phone layout were checked in a browser. The full middle has only been played by the bot, and the owner is playtesting now, so expect balance feedback.

Not built, only ideas: sound, a proper FCC construction sequence, more CMS in-jokes, more kinds of minigame.
