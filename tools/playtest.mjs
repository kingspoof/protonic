// Plays the game without a browser to check pacing: node tools/playtest.mjs [runs] [skill] [grant clicks per second] [belief in wrong theories]
// skill is how close to optimal the player is (1 = perfect; 0.6 = casual).
import * as G from '../js/sim.js';
import { DISCOVERIES, DEAD_ENDS, STAGES } from '../js/data.js';

const runs = Number(process.argv[2] || 5);
const skill = Number(process.argv[3] || 0.7);
const mash = Number(process.argv[4] || 0); // grant proposals per second
const believe = Number(process.argv[5] || 0); // chance of chasing each wrong theory
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const money = [];
let current;
G.bus.addEventListener('discovery', ({ detail: { d } }) => G.guess(current, d.id, Math.random() < skill ? 0 : 1));

// A theory with the layers it needs built: buy it, design an experiment, and fix the design if the shift crew complains.
function design(s, d) {
  const best = { beam: d.theory.good.beam, look: d.theory.good.look, layers: Object.keys(d.needs) };
  if (Math.random() < skill) return best;
  const slip = Math.floor(Math.random() * 3);
  if (slip === 0) return { ...best, beam: (best.beam + 1) % 3 };
  if (slip === 1) return { ...best, look: d.theory.looks.filter((l) => l !== best.look)[Math.floor(Math.random() * 2)] };
  return { ...best, layers: best.layers.slice(1) };
}

let redesigns = 0;
function play(verbose) {
  const s = current = G.newState();
  let think = 0, red = 0, standby = 0, crises = 0;
  const seen = {}, chase = DEAD_ENDS.filter(() => Math.random() < believe);
  while (!s.won && s.t < 7200) {
    const before = s.crisis;
    G.tick(s, 0.25);
    if (G.rates(s).net < 0) red += 0.25;
    if (s.crisis) standby += 0.25;
    if (s.crisis && !before) crises++;
    for (let i = 0; i < mash / 4; i++) G.writeGrant(s);
    if (s.incident && Math.random() < 0.05 * skill) G.resolveIncident(s);
    if (s.council && Math.random() < 0.03) G.answerCouncil(s, Math.random() < 0.6 ? 0 : 1);
    if (s.crisis && Math.random() < 0.25) G.writeGrant(s);

    think -= 0.25;
    if (think > 0) continue;
    think = 1.5 / skill;

    const todo = DISCOVERIES.filter((d) => !s.discovered[d.id]);
    const ideas = [...chase.filter((d) => !s.excluded[d.id]), ...todo];
    const report = s.analyses[s.active]?.report;
    if (report?.flaw && G.runExperiment(s, s.active, design(s, G.DISC[s.active]))) {
      redesigns++;
      think = 8 / skill;
      continue;
    }
    if (s.active && DEAD_ENDS.includes(G.DISC[s.active]) && G.exclude(s) === 'excluded') { think = 8 / skill; continue; }
    if (!s.active) {
      const idea = ideas.find((d) => d.theory && G.fundTheory(s, d.id));
      const test = idea || ideas.find((d) => s.theories[d.id] && !s.discovered[d.id] && !s.excluded[d.id] && Object.keys(d.needs).every((id) => s.parts[id] >= d.needs[id]) && G.runExperiment(s, d.id, design(s, d)));
      if (test) { think = 10 / skill; continue; }
    }
    if (!s.active || G.isCapped(s, G.DISC[s.active])) {
      const next = todo.find((d) => !d.theory && !G.missingFor(s, d).length && !G.isCapped(s, d));
      if (next && next.id !== s.active) {
        G.startAnalysis(s, next.id);
        think = 5 / skill; // reading the card
        continue;
      }
    }
    if (s.active) {
      const an = s.analyses[s.active];
      if (!s.tools.autowin) an.win = G.bestWindow(an);
      if (!s.tools.bdt) an.cut = 0.37 * skill;
      const z = G.activeStats(s).z;
      if (an.p > 0.08 && z > 5.2) G.claim(s);
      else if (G.isCapped(s, G.DISC[s.active]) && z > 3 && !s.evidence[s.active]) G.claim(s);
    }
    const items = G.shopItems(s).filter((i) => !i.missing.length).sort((a, b) => a.cost - b.cost);
    const progress = items.filter((i) => /^(stage|part|tool)/.test(i.key));
    // Like a player reading the task list: buy what the next analysis is missing first.
    const wanted = todo.flatMap((d) => [`stage:${d.stage}`, ...Object.keys(d.needs).filter((id) => s.parts[id] < d.needs[id]).map((id) => `part:${id}`)]);
    const rank = (i) => { const r = wanted.indexOf(i.key); return r < 0 ? 99 : r; };
    const target = progress.sort((a, b) => rank(a) - rank(b))[0];
    const extra = items.find((i) => !/^(stage|part|tool)/.test(i.key));
    const choice = target?.affordable ? target
      : extra?.affordable && (!target || extra.cost < target.cost * 0.35) ? extra : null;
    if (choice) {
      G.buy(s, choice.key);
      if (choice.key.startsWith('stage') && verbose) console.log(`${fmt(s.t)}  ---- ${STAGES[s.stage].name}`);
    }
    for (const id of Object.keys({ ...s.discovered, ...s.excluded })) {
      if (!seen[id]) { seen[id] = 1; if (verbose) console.log(`${fmt(s.t)}  ${id.padEnd(8)} fund=${s.funding.toFixed(0)}`); }
    }
  }
  if (verbose) console.log(`${fmt(s.t)}  won=${s.won} intensity=${s.intensity} outreach=${s.outreach} missing=${DISCOVERIES.filter((d) => !s.discovered[d.id]).map((d) => d.id)}\n`);
  money.push({ red, standby, crises });
  return s.won ? s.t : Infinity;
}

const times = Array.from({ length: runs }, (_, i) => play(i === 0)).sort((a, b) => a - b);
console.log(`skill ${skill}: ${times.filter(Number.isFinite).length}/${runs} finished, median ${fmt(times[Math.floor(runs / 2)])}, range ${fmt(times[0])}-${fmt(times[runs - 1])}, ${(redesigns / runs).toFixed(1)} redesigns per run`);
const mean = (key) => money.reduce((sum, m) => sum + m[key], 0) / runs;
console.log(`per run: ${mean('red').toFixed(0)} s losing money, ${mean('crises').toFixed(1)} times out of money, ${mean('standby').toFixed(0)} s on standby`);
