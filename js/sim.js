// Pure game logic: no DOM, so tools/playtest.mjs can run it in Node.
import { STAGES, PARTS, TOOLS, DISCOVERIES, DEAD_ENDS, TREE, COUNCIL, BUDGET, INCIDENTS, NEWS } from './data.js';

export const BINS = 40;
export const DISCOVERY_Z = 5;
export const EVIDENCE_Z = 3;

const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
export const STAGE = byId(STAGES);
export const PART = byId(PARTS);
export const DISC = byId([...DISCOVERIES, ...DEAD_ENDS]);
const stageIndex = (id) => STAGES.findIndex((s) => s.id === id);

export const bus = new EventTarget();
const emit = (type, detail) => bus.dispatchEvent(Object.assign(new Event(type), { detail }));

export function newState() {
  return {
    v: 1, t: 0, funding: 0, spent: 0, collisions: 0,
    stage: 0, parts: Object.fromEntries(PARTS.map((p) => [p.id, p.start || 0])),
    intensity: 0, outreach: 0, tools: {},
    discovered: {}, evidence: {}, guesses: {}, theories: {}, excluded: {}, analyses: {}, active: null,
    retractions: 0, crisis: false, won: false,
    council: null, incident: null, budget: null, slowUntil: 0,
    patience: 1, // of the grant reviewers
    next: { council: 100, incident: 75, budget: 150, news: 25 },
    log: [{ t: 0, text: 'You are a proton. You are in a bottle of hydrogen. Someone opens the valve.', kind: 'info' }],
  };
}

export function log(s, text, kind = 'info') {
  s.log.unshift({ t: s.t, text, kind });
  s.log.length = Math.min(s.log.length, 60);
  emit('log', { text, kind });
}

// ---------- rates ----------
const TRIGGER_MULT = [1, 1.5, 2.2, 3.5];
const RUN_PER_INTENSITY = 0.2;
const RESTART_SECS = 10; // seconds of grant needed to leave standby

export function rates(s) {
  const st = STAGES[s.stage];
  const trouble = s.budget ? BUDGET[s.budget.i] : {};
  const grant = st.grant * (1 + 0.2 * s.outreach) * (trouble.grant ?? 1);
  // Brighter beams use more electricity. Standby is cheap, so a crisis always ends.
  const run = st.run * (1 + RUN_PER_INTENSITY * s.intensity) * (trouble.power ?? 1) * (s.crisis ? 0.3 : 1);
  const slow = (s.crisis ? 0.25 : 1) * (s.t < s.slowUntil ? 0.4 : 1);
  return {
    grant, run, net: grant - run,
    lumi: st.lumi * 1.2 ** s.intensity * TRIGGER_MULT[s.parts.trigger] * slow,
  };
}

// ---------- statistics ----------
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x < 0 ? -y : y;
}
const gaussCdf = (x, mu, sigma) => 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));

function poisson(mean) {
  if (mean <= 0) return 0;
  if (mean > 30) {
    const g = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * g));
  }
  const limit = Math.exp(-mean);
  let k = 0;
  for (let p = Math.random(); p > limit; p *= Math.random()) k++;
  return k;
}

// Better detectors make narrower peaks.
export function resolution(s, d) {
  if (!d.res.length) return d.sigma;
  const avg = d.res.reduce((sum, id) => sum + s.parts[id], 0) / d.res.length;
  return d.sigma * Math.min(1.5, Math.max(0.45, 1 / (1 + 0.35 * (avg - 1))));
}

// Expected signal and background per bin for the full dataset.
function expectation(s, d) {
  const [lo, hi] = d.range;
  const w = (hi - lo) / BINS;
  const sigma = resolution(s, d);
  const S1 = d.S1 * signalLeft(s, d) * (d.boost?.[STAGES[s.stage].id] || 1);
  const kappa = d.k / (hi - lo);
  const area = (a, b) => (Math.exp(-kappa * (a - d.mu)) - Math.exp(-kappa * (b - d.mu))) / kappa;
  const amp = (d.S1 / d.snr) ** 2 / area(d.mu - 1.5 * d.sigma, d.mu + 1.5 * d.sigma);
  const sig = [], bkg = [];
  for (let i = 0; i < BINS; i++) {
    const a = lo + i * w;
    sig.push(S1 * (gaussCdf(a + w, d.mu, sigma) - gaussCdf(a, d.mu, sigma)));
    bkg.push(amp * area(a, a + w));
  }
  return { sig, bkg };
}

export const effSignal = (h) => Math.exp(-((h / 0.7) ** 2));
export const effBackground = (h) => Math.exp(-3 * h);
const BEST_CUT = 0.3675; // maximises effSignal/√effBackground

export function windowStats(an, i0, i1) {
  const es = effSignal(an.cut), eb = effBackground(an.cut);
  let obs = 0, exp = 0;
  for (let i = i0; i <= i1; i++) {
    obs += an.S[i] * es + an.B[i] * eb;
    exp += an.meanB[i] * eb;
  }
  return { obs, exp, z: exp > 0 ? (obs - exp) / Math.sqrt(exp) : 0 };
}

export const activeStats = (s) => {
  const an = s.analyses[s.active];
  return an ? windowStats(an, an.win[0], an.win[1]) : null;
};

export function bestWindow(an) {
  let best = [18, 21], bestZ = -Infinity;
  for (let width = 3; width <= 16; width++) {
    for (let i = 0; i + width <= BINS; i++) {
      const { z } = windowStats(an, i, i + width - 1);
      if (z > bestZ) { bestZ = z; best = [i, i + width - 1]; }
    }
  }
  return best;
}

// ---------- secrets ----------
// What the player may be told about an analysis or a part right now.
export function describe(s, d) {
  if (d.see && !s.discovered[d.id]) return { name: d.code, short: `“${d.code}”`, what: d.see, title: `Unknown signal: ${d.see}`, secret: true };
  return { name: d.name, short: d.channel, what: d.channel, title: d.title, secret: false };
}
const hidden = (s, p) => p.secret && !s.discovered[p.secret.until];
export const partName = (s, p) => (hidden(s, p) ? p.secret.name : p.name);

export const GUESS_BONUS = 0.2;
// One guess per discovery. A right one pays extra, a wrong one costs nothing but pride.
export function guess(s, id, option) {
  const d = DISC[id];
  if (!d?.guess || !s.discovered[id] || id in s.guesses) return null;
  const right = option === 0;
  s.guesses[id] = right;
  if (right) {
    const bonus = d.reward * GUESS_BONUS;
    s.funding += bonus;
    log(s, `You knew what it was before the theorists did. +${bonus.toFixed(1)} MCHF.`, 'good');
  }
  return right;
}

// ---------- theories and experiments ----------
// done, excluded, running (has a dataset), ready (predictions bought), open (can be bought) or closed
export function theoryState(s, d) {
  if (s.discovered[d.id]) return 'done';
  if (s.excluded[d.id]) return 'excluded';
  if (s.analyses[d.id]) return 'running';
  if (s.theories[d.id]) return 'ready';
  return TREE[d.id].from.every((id) => s.discovered[id] || s.excluded[id]) ? 'open' : 'closed';
}

export function fundTheory(s, id) {
  const d = DISC[id];
  if (!d?.theory || theoryState(s, d) !== 'open' || s.funding < d.theory.cost) return false;
  s.funding -= d.theory.cost;
  s.spent += d.theory.cost;
  s.theories[id] = true;
  log(s, `Theory funded: “${d.code}”. The theorist asked for chalk and a window.`, 'good');
  emit('change');
  return true;
}

// The first mistake in a design, or null. Also the order in which the shift crew notices them.
const blindIn = (s, d, layers) => Object.keys(d.needs).filter((id) => !layers.includes(id) || s.parts[id] < d.needs[id]);
export function designFlaw(s, d, design) {
  const { good } = d.theory;
  if (design.look !== good.look) return 'look';
  return blindIn(s, d, design.layers)[0] || (design.beam !== good.beam ? 'beam' : null);
}

// How much of the signal a design keeps. A slightly wrong beam is slow, everything else is hopeless.
// A wrong theory has no signal to keep.
function designQuality(s, d, design) {
  const { good } = d.theory;
  if (d.wrong || design.look !== good.look) return 0;
  return 0.1 ** blindIn(s, d, design.layers).length * [1, 0.75, 0.25][Math.abs(design.beam - good.beam)];
}
export function signalLeft(s, d) {
  const an = s.analyses[d.id];
  if (d.fluke && an?.design && !an.design.flaw) return an.p < d.fluke ? 1 : 0; // looks real, then fades
  return an?.design?.quality ?? 1;
}
// Every layer after the first makes more data to read out.
export const readoutSpeed = (layers) => 0.85 ** Math.max(0, layers.length - 1);

const REPORT_AT = 0.12;
// Fixing what the shift crew complained about is free. They would rather not sit through it again.
export const setupCost = (s, d) => (s.analyses[d.id]?.report?.flaw ? 0 : d.theory.setup);
export function runExperiment(s, id, { beam, look, layers }) {
  const d = DISC[id];
  if (!d?.theory || s.discovered[id] || s.excluded[id] || missingFor(s, d).length) return false;
  const cost = setupCost(s, d);
  if (s.funding < cost) return false;
  if (!(beam in [0, 0, 0]) || !look || layers.some((l) => !s.parts[l])) return false;
  s.funding -= cost;
  s.spent += cost;
  const design = { beam, look, layers: [...layers] };
  // Judged once, with the detector as it is now: a later upgrade needs a new run.
  s.analyses[id] = { ...emptyAnalysis(), design: { ...design, flaw: designFlaw(s, d, design), quality: designQuality(s, d, design) }, report: null };
  s.active = id;
  emit('change');
  return true;
}

// With a full dataset and still no bump, either the design is bad, or the theory is.
export const canExclude = (s) => !!s.analyses[s.active]?.design && !DISC[s.active].cap && s.analyses[s.active].p >= 1;
export function exclude(s) {
  const d = DISC[s.active], an = s.analyses[s.active];
  if (!canExclude(s)) return null;
  if (an.design.flaw || !d.wrong) {
    const reason = an.design.flaw ? 'design' : 'bump';
    log(s, reason === 'design' ? 'The referees ask if your experiment could have seen it at all. It could not.' : 'The referees think they can see a bump. Look again.', 'bad');
    emit('refused', { d, reason });
    return reason;
  }
  s.excluded[d.id] = s.t;
  s.funding += d.reward;
  s.active = null;
  delete s.analyses[d.id];
  log(s, `Ruled out: “${d.code}”. +${d.reward} MCHF.${s.evidence[d.id] ? ' Your earlier evidence has quietly left the website.' : ''}`, 'info');
  emit('excluded', { d });
  emit('change');
  return 'excluded';
}

// ---------- analyses ----------
const zeros = () => Array(BINS).fill(0);
const emptyAnalysis = () => ({ p: 0, S: zeros(), B: zeros(), meanB: zeros(), cut: 0, win: [3, 7], cooldown: 0 });

export function missingFor(s, d) {
  const out = [];
  if (s.stage < stageIndex(d.stage)) out.push(STAGE[d.stage].short);
  if (d.theory) { // which parts it takes is for the player to work out
    if (!s.theories[d.id] && !s.analyses[d.id]) out.push('a theory');
    return out;
  }
  for (const [id, level] of Object.entries(d.needs)) {
    if (s.parts[id] < level) out.push(partName(s, PART[id]) + (PART[id].costs.length > 1 ? ` Lv ${level}` : ''));
  }
  return out;
}

export const isCapped = (s, d) => {
  const cap = d.cap?.[STAGES[s.stage].id];
  return cap !== undefined && (s.analyses[d.id]?.p ?? 0) >= cap;
};

export function startAnalysis(s, id) {
  const d = DISC[id];
  if (!d || s.discovered[id] || s.excluded[id] || missingFor(s, d).length) return false;
  if (d.theory && !s.analyses[id]) return false; // needs a design first
  s.active = id;
  s.analyses[id] ||= emptyAnalysis();
  emit('change');
  return true;
}

// A capped dataset cannot be fixed by waiting, so an unlucky one must not leave the player stuck
// below 3σ. Redraw it until it lands on clear evidence.
function reprocess(an, sig, bkg) {
  for (let tries = 0; tries < 200; tries++) {
    const trial = { ...an, cut: BEST_CUT };
    const [i0, i1] = bestWindow(trial);
    const { z } = windowStats(trial, i0, i1);
    if (z > 3.6 && z < 4.7) return;
    an.S = sig.map((m) => poisson(m * an.p));
    an.B = bkg.map((m) => poisson(m * an.p));
  }
}

function collect(s, dt, lumi) {
  const d = DISC[s.active], an = s.analyses[s.active];
  const cap = d.cap?.[STAGES[s.stage].id] ?? Infinity;
  if (an.design) lumi *= readoutSpeed(an.design.layers);
  const dp = Math.min((lumi * dt) / (d.secs * STAGE[d.stage].lumi), Math.max(0, cap - an.p));
  if (dp > 0) {
    const { sig, bkg } = expectation(s, d);
    an.p += dp;
    for (let i = 0; i < BINS; i++) {
      an.S[i] += poisson(sig[i] * dp);
      an.B[i] += poisson(bkg[i] * dp);
      an.meanB[i] += bkg[i] * dp;
    }
    if (an.p >= cap && !an.design?.flaw) reprocess(an, sig, bkg);
  }
  if (an.design && !an.report && an.p >= REPORT_AT) {
    const { flaw } = an.design;
    an.report = { flaw, text: flaw ? d.theory.report[flaw] : 'The experiment works. If the theory is right, there will be a bump.' };
    log(s, `Shift report: ${an.report.text}`, flaw ? 'bad' : 'good');
    emit('change');
  }
  if (s.tools.bdt) an.cut = BEST_CUT;
  if (s.tools.autowin) an.win = bestWindow(an);
  // The automatic claim waits for a margin, so scanning many windows does not claim noise.
  const capped = d.cap?.[STAGES[s.stage].id];
  if (s.tools.postdoc && !capped && an.p > 0.05 && activeStats(s).z >= DISCOVERY_Z + 0.4) claim(s);
}

export function claim(s) {
  const d = DISC[s.active], an = s.analyses[s.active];
  if (!d || s.t < an.cooldown) return null;
  const { z } = activeStats(s);
  an.cooldown = s.t + 4;
  const canDiscover = !d.wrong && !d.cap?.[STAGES[s.stage].id]; // the HL-LHC alone only gives evidence for HH
  if (z >= DISCOVERY_Z && canDiscover) {
    s.discovered[d.id] = Math.max(s.t, 0.1);
    s.funding += d.reward;
    s.active = null;
    delete s.analyses[d.id];
    log(s, `Discovery: ${d.title}. +${d.reward} MCHF.`, 'good');
    if (d.id === 'hh') s.won = true;
    emit('discovery', { d, z });
    emit('change');
    return 'discovery';
  }
  if (z >= EVIDENCE_Z) {
    if (!s.evidence[d.id]) {
      s.evidence[d.id] = s.t;
      const bonus = d.reward * 0.25;
      s.funding += bonus;
      log(s, `Evidence (${z.toFixed(1)}σ) for ${describe(s, d).short}. +${bonus.toFixed(1)} MCHF. ${z >= DISCOVERY_Z ? 'The other experiment does not see it, so no discovery.' : 'The word "discovery" is not allowed yet.'}`, 'good');
      emit('evidence', { d, z });
      emit('change');
    } else {
      log(s, `Still only ${z.toFixed(1)}σ. You already published the evidence.`, 'info');
    }
    return 'evidence';
  }
  const loss = s.funding * 0.15;
  s.funding -= loss;
  s.retractions++;
  log(s, `Retracted: your ${z.toFixed(1)}σ "discovery" was a fluctuation. −${loss.toFixed(1)} MCHF. Somewhere, a loose fibre-optic cable nods.`, 'bad');
  emit('retraction', { d, z });
  return 'retraction';
}

// ---------- shop ----------
export function shopItems(s) {
  const items = [];
  const add = (o) => {
    const missing = (o.req || []).filter((id) => !s.discovered[id]).map((id) => describe(s, DISC[id]).short);
    if (o.reqEvidence && !s.evidence[o.reqEvidence] && !s.discovered[o.reqEvidence]) missing.push(`3σ evidence for ${DISC[o.reqEvidence].channel}`);
    items.push({ ...o, missing, affordable: s.funding >= o.cost });
  };
  const st = STAGES[s.stage + 1];
  if (st) add({ key: `stage:${st.id}`, kind: 'accelerator', name: st.name, sub: st.energy, desc: st.blurb, cost: st.cost, req: st.req, reqEvidence: st.reqEvidence });
  add({ key: 'intensity', kind: 'accelerator', name: 'Beam intensity', sub: `Lv ${s.intensity + 1}`, desc: 'More protons per bunch. More company for you, and a bigger electricity bill. ×1.2 data.', cost: 2.5 * 2.05 ** s.intensity });
  for (const p of PARTS) {
    const level = s.parts[p.id];
    if (level >= p.costs.length) continue;
    add({ key: `part:${p.id}`, kind: 'detector', name: partName(s, p), sub: p.costs.length > 1 ? `Lv ${level + 1}` : '', desc: hidden(s, p) ? p.secret.desc : p.desc[level], cost: p.costs[level], req: p.reqs[level], color: p.color });
  }
  for (const t of TOOLS) {
    if (!s.tools[t.id]) add({ key: `tool:${t.id}`, kind: 'people', name: t.name, sub: '', desc: t.desc, cost: t.cost, req: t.req });
  }
  add({ key: 'outreach', kind: 'people', name: 'Public outreach', sub: `Lv ${s.outreach + 1}`, desc: 'Open days, documentaries, a gift shop. +20% grant.', cost: 3 * 2.3 ** s.outreach });
  return items;
}

export function buy(s, key) {
  const item = shopItems(s).find((i) => i.key === key);
  if (!item || item.missing.length || !item.affordable) return false;
  s.funding -= item.cost;
  s.spent += item.cost;
  const [type, id] = key.split(':');
  if (type === 'stage') {
    s.stage++;
    // A new machine that changes the signal rate means a new dataset.
    for (const d of DISCOVERIES) {
      if (d.boost?.[id] && s.analyses[d.id]) {
        const { design } = s.analyses[d.id];
        s.analyses[d.id] = emptyAnalysis();
        if (design) Object.assign(s.analyses[d.id], { design, report: null });
      }
    }
    log(s, `${item.name} is online: ${item.sub}.`, 'good'); emit('stage', STAGES[s.stage]);
  } else if (type === 'part') { s.parts[id]++; log(s, `Installed: ${item.name} ${item.sub}`.trim() + '.', 'good'); emit('part', PART[id]); }
  else if (type === 'tool') { s.tools[id] = true; log(s, `${item.name}: done.`, 'good'); }
  else s[type]++;
  emit('change');
  return true;
}

// ---------- funding and incidents ----------
// Reviewers tire of you: each proposal pays less until they have had a rest, but never nothing.
export const grantValue = (s) => STAGES[s.stage].grant * Math.max(0.03, 0.8 * s.patience);

export function writeGrant(s) {
  s.funding += grantValue(s);
  s.patience *= 0.6;
  emit('grant');
}

export const councilStakes = (s, o) => ({ win: STAGES[s.stage].grant * o.secs, lose: STAGES[s.stage].grant * o.secs * 0.25 });

export function answerCouncil(s, index) {
  if (!s.council) return;
  const o = COUNCIL[s.council.q].options[index];
  s.council = null;
  const { win: amount, lose } = councilStakes(s, o);
  if (Math.random() < o.p) {
    s.funding += amount;
    log(s, `Council: ${o.ok} +${amount.toFixed(1)} MCHF.`, 'good');
    emit('outcome', { title: o.t, text: o.ok, amount });
  } else {
    const loss = Math.min(s.funding, lose);
    s.funding -= loss;
    log(s, `Council: ${o.bad} −${loss.toFixed(1)} MCHF.`, 'bad');
    emit('outcome', { title: o.t, text: o.bad, amount: -loss });
  }
  emit('change');
}

export function resolveIncident(s) {
  if (!s.incident) return;
  const bonus = STAGES[s.stage].grant * 8;
  s.funding += bonus;
  s.incident = null;
  log(s, `Crisis handled. +${bonus.toFixed(1)} MCHF for the safety report.`, 'good');
  emit('outcome', { title: 'Crisis handled', text: 'You were paid for the safety report.', amount: bonus });
  emit('change');
}

export const restartCost = (s) => STAGES[s.stage].grant * RESTART_SECS;

const pick = (list) => Math.floor(Math.random() * list.length);

function schedule(s) {
  if (s.council && s.t > s.council.until) {
    s.council = null;
    log(s, 'You missed the Council meeting. They approved the minutes of the previous one.', 'info');
    emit('change');
  }
  if (s.incident && s.t > s.incident.until) {
    s.incident = null;
    s.slowUntil = s.t + 15;
    log(s, 'Nobody reacted in time. Running at 40% for 15 s.', 'bad');
    emit('change');
  }
  if (s.stage > 0 && s.t > s.next.council && !s.council && !s.incident) {
    s.council = { q: pick(COUNCIL), until: s.t + 40 };
    s.next.council = s.t + 100 + Math.random() * 50;
    emit('change');
  }
  if (s.t > s.next.incident && !s.incident && !s.council) {
    s.incident = { i: pick(INCIDENTS), until: s.t + 14 };
    s.next.incident = s.t + 80 + Math.random() * 60;
    emit('change');
  }
  if (s.budget && s.t > s.budget.until) {
    const { t, levy } = BUDGET[s.budget.i];
    s.budget = null;
    if (levy) {
      const loss = s.funding * levy;
      s.funding -= loss;
      log(s, `${t}: −${loss.toFixed(1)} MCHF.`, 'bad');
      emit('outcome', { title: t, text: 'Time is up.', amount: -loss });
    } else log(s, `${t}: over, for now.`, 'info');
    emit('change');
  }
  if (s.stage > 0 && s.t > s.next.budget && !s.budget) {
    const i = pick(BUDGET);
    s.budget = { i, until: s.t + BUDGET[i].secs };
    s.next.budget = s.budget.until + 45 + Math.random() * 45;
    log(s, `${BUDGET[i].t}. ${BUDGET[i].d}`, 'bad');
    emit('change');
  }
  if (s.t > s.next.news) {
    s.next.news = s.t + 35 + Math.random() * 30;
    log(s, NEWS[pick(NEWS)], 'news');
  }
}

export function tick(s, dt) {
  s.t += dt;
  s.patience = Math.min(1, s.patience + dt / 30);
  const r = rates(s);
  s.funding += r.net * dt;
  s.collisions += r.lumi * dt * 4e6;
  if (s.active) collect(s, dt, r.lumi);
  // The electricity bill grows with the machine; unpaid, the beam slows down.
  const crisis = s.crisis ? s.funding < restartCost(s) : s.funding <= 0 && r.net < 0;
  if (s.funding < 0) s.funding = 0;
  if (crisis !== s.crisis) {
    s.crisis = crisis;
    if (crisis) log(s, `Out of money. The beam is on standby until you have ${restartCost(s).toFixed(1)} MCHF. Write a grant proposal!`, 'bad');
    else log(s, 'The electricity is back on.', 'good');
    emit('change');
  }
  schedule(s);
}
