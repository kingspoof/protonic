# Protonic

You are a proton. Discover the Standard Model, build a detector, survive the funding committee, and make HH → bbττ.

An idle game with a bump-hunt minigame. Plain HTML, CSS and JavaScript: no build step, no dependencies.

## Run it

```bash
npm start
```

Then open http://localhost:8137. Add `?speed=10` to play faster while testing; that also exposes `window.protonic` in the console.

## Host it on GitHub Pages

Push to GitHub, then Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`.

## Where things are

- `js/data.js`: all content (machines, detector parts, analyses, constants, jokes). Start here to change the game.
- `js/sim.js`: game rules, without any DOM.
- `js/detector.js`, `js/plot.js`: the event display and the histogram. `js/scene.js` is the small 3D engine behind the first.
- `js/reveal.js`: the burst behind a new particle.
- `js/main.js`: the interface, saving and the game loop.
- `tools/playtest.mjs`: a bot that plays the game to check pacing. Run `npm run playtest` after changing costs or times.

## Physics

Masses and constants are real, rounded from the PDG. Event yields, costs and timings are tuned for fun. Some plots are simplified: the W peak has no Jacobian edge, and di-Higgs is drawn as a cleaner bump than anyone will ever see. Quarks and leptons light up in the chart with the discovery that shows them best in this game, not always the one that found them first. Every designed experiment also uses the accelerator you are at, and the twins turn up decades too early. In reality supersymmetry and extra dimensions are constrained, not disproved. The hint of a wrong theory's bump fades on schedule.
