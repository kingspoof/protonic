import { STAGES, PARTS, TOOLS, DISCOVERIES, PARTICLES, COMPOSITES, CONSTANTS, COUNCIL, BUDGET, INCIDENTS } from './data.js';
import * as G from './sim.js';
import { drawDetector, makeEvent, finalEvent } from './detector.js';
import { drawPlot, binAt } from './plot.js';
import { playBurst } from './reveal.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'protonic-save-v1';
const speed = Number(new URLSearchParams(location.search).get('speed')) || 1; // ?speed=10 for testing
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- formatting ----------
const money = (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)} BCHF` : `${v.toFixed(v < 100 ? 1 : 0)} MCHF`);
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const sym = (t) => t.replace(/_([\p{L}]+)/gu, '<sub>$1</sub>');
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function big(v) {
  if (v < 1e4) return Math.floor(v).toString();
  const e = Math.floor(Math.log10(v));
  return `${(v / 10 ** e).toFixed(2)}×10${[...String(e)].map((c) => SUP[c]).join('')}`;
}

// ---------- save ----------
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE));
    if (saved?.state?.v !== 1) return null;
    const fresh = G.newState();
    const s = { ...fresh, ...saved.state, next: { ...fresh.next, ...saved.state.next } };
    s.next.budget = Math.max(s.next.budget, s.t + 20); // saves from before budget trouble existed
    // While you were away, only the paperwork continued. Five minutes of it at most.
    const away = Math.min(300, Math.max(0, (Date.now() - saved.at) / 1000));
    s.funding += Math.max(0, G.rates(s).net) * away;
    return s;
  } catch { return null; }
}
let resetting = false;
function save() {
  if (resetting || s.t === 0) return; // t = 0: the intro is still open
  try { localStorage.setItem(SAVE, JSON.stringify({ at: Date.now(), state: s })); } catch { /* private mode: play without saving */ }
}
function restart() {
  resetting = true;
  try { localStorage.removeItem(SAVE); } catch { /* nothing to remove */ }
  location.reload();
}

const loaded = load();
const s = loaded || G.newState();
if (speed !== 1) window.protonic = { s, G };

// ---------- sidebar ----------
let tab = 'research';
let lastHtml = '';

function researchTab() {
  const cards = { ready: '', locked: '', done: '' };
  let lockedShown = 0;
  for (const d of DISCOVERIES) {
    if (s.discovered[d.id]) {
      cards.done = `<div class="card locked"><div class="row"><b>${d.channel}</b><span>${clock(s.discovered[d.id])}</span></div></div>` + cards.done;
      continue;
    }
    const missing = G.missingFor(s, d), about = G.describe(s, d);
    if (!missing.length) {
      const on = s.active === d.id;
      const note = s.evidence[d.id] ? 'Evidence published. Needs 5σ.' : about.title;
      cards.ready += `<button class="card ${on ? 'active' : 'can'}" data-start="${d.id}"><div class="row"><b>${about.name}</b><span>${on ? 'running' : 'start'}</span></div><p>${note}</p></button>`;
    } else if (lockedShown++ < 3) {
      cards.locked += `<div class="card locked"><div class="row"><b>${about.name}</b><span>${about.secret ? '?' : d.channel}</span></div><p class="need">Needs ${missing.join(', ')}</p></div>`;
    }
  }
  return (cards.ready ? `<h3>Ready to run</h3>${cards.ready}` : '')
    + (cards.locked ? `<h3>Coming up</h3>${cards.locked}` : '')
    + (cards.done ? `<h3>Published</h3>${cards.done}` : '');
}

function buildTab(items) {
  const next = DISCOVERIES.find((d) => !s.discovered[d.id] && G.missingFor(s, d).length);
  const wanted = (key) => {
    if (!next) return false;
    const [type, id] = key.split(':');
    return type === 'stage' ? s.stage < STAGES.findIndex((x) => x.id === next.stage) : type === 'part' && next.needs[id] > s.parts[id];
  };
  const groups = [['accelerator', 'Accelerator'], ['detector', 'Detector'], ['people', 'People and software']];
  return groups.map(([kind, title]) => {
    const open = items.filter((i) => i.kind === kind && !i.missing.length);
    const locked = items.filter((i) => i.kind === kind && i.missing.length).slice(0, 2);
    if (!open.length && !locked.length) return '';
    return `<h3>${title}</h3>` + open.map((i) => `<button class="card ${i.affordable ? 'can' : ''}" data-buy="${i.key}" ${i.affordable ? '' : 'disabled'}>
        <div class="row"><b>${i.name}</b><span class="cost">${money(i.cost)}</span></div>
        <p>${i.sub ? `${i.sub}. ` : ''}${i.desc}</p>${wanted(i.key) ? `<p class="need">Needed for: ${G.describe(s, next).name}</p>` : ''}</button>`).join('')
      + locked.map((i) => `<div class="card locked"><div class="row"><b>${i.name}</b><span>${money(i.cost)}</span></div><p class="need">First publish ${i.missing.join(' and ')}</p></div>`).join('');
  }).join('');
}

const known = (key) => new Set(DISCOVERIES.filter((d) => s.discovered[d.id]).flatMap((d) => d[key] || []));
const css = (group) => (group === 'gauge' ? 'gauge-p' : group);

// The Standard Model as a chart. Slots in `fresh` light up, for the reveal.
function smChart(fresh = []) {
  const ps = known('particles'), cs = known('composites');
  const slot = (p, got, note) => (got
    ? `<div class="got ${css(p.group || 'composite')} ${fresh.includes(p.id) ? 'fresh' : ''}" title="${note}"><b>${sym(p.sym)}</b>${p.name}${p.mass ? `<br>${p.mass}` : ''}</div>`
    : '<div role="img" aria-label="undiscovered">?</div>');
  return `<div class="sm-heads"><span>I</span><span>II</span><span>III</span><span>forces</span><span>mass</span></div>
    <div class="sm">${PARTICLES.map((p) => (p ? slot(p, ps.has(p.id), `Charge ${p.charge}`) : '<div class="gap"></div>')).join('')}</div>
    <p class="sm-note">Made of the above</p>
    <div class="sm made">${COMPOSITES.map((c) => slot(c, cs.has(c.id), `Made of ${c.made}`)).join('')}</div>`;
}

function codexTab() {
  const ps = known('particles'), cs = known('constants');
  const rows = CONSTANTS.filter((c) => cs.has(c.id)).map((c) => `<tr><td>${sym(c.sym)}</td><td>${c.name}</td><td>${c.value}</td></tr>`).join('');
  const left = CONSTANTS.length - cs.size;
  return `<h3>Particles, ${ps.size} of ${PARTICLES.filter(Boolean).length}</h3>${smChart()}<h3>Constants, ${cs.size} of ${CONSTANTS.length}</h3><table>${rows}</table>
    ${left ? `<p class="sm-note">${left} more that nature has not told you about.</p>` : ''}`;
}

function logTab() {
  return `<ul class="log">${s.log.map((l) => `<li class="${l.kind}"><time>${clock(l.t)}</time><span>${l.text}</span></li>`).join('')}</ul>
    <button class="btn" id="reset">Start over</button>`;
}

function renderSidebar() {
  const items = G.shopItems(s);
  const html = tab === 'research' ? researchTab() : tab === 'build' ? buildTab(items) : tab === 'codex' ? codexTab() : logTab();
  if (html !== lastHtml) { $('tab').innerHTML = html; lastHtml = html; }
  const canBuild = items.some((i) => i.affordable && !i.missing.length && i.key.includes(':'));
  const canStart = !s.active && DISCOVERIES.some((d) => !s.discovered[d.id] && !G.missingFor(s, d).length);
  document.querySelectorAll('nav button').forEach((b) => {
    b.setAttribute('aria-selected', b.dataset.tab === tab);
    b.classList.toggle('new', b.dataset.tab !== tab && ((b.dataset.tab === 'build' && canBuild) || (b.dataset.tab === 'research' && canStart)));
  });
}

function showTab(name) {
  tab = name;
  lastHtml = '';
  renderSidebar();
  $('tab').scrollTop = 0;
}

document.querySelector('nav').addEventListener('click', (e) => e.target.dataset.tab && showTab(e.target.dataset.tab));
$('tab').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.start) G.startAnalysis(s, b.dataset.start);
  else if (b.dataset.buy) G.buy(s, b.dataset.buy);
  else if (b.id === 'reset') {
    if (b.dataset.sure) return restart();
    b.dataset.sure = '1';
    b.textContent = 'Really delete all progress?';
    return;
  }
  render();
});

// ---------- alerts ----------
let budgetKey = '';
function renderBudget() {
  const key = s.budget ? `${s.budget.i}/${s.budget.until}` : '';
  const b = s.budget && BUDGET[s.budget.i];
  if (key !== budgetKey) {
    budgetKey = key;
    const effect = !b ? '' : b.levy ? `Takes ${b.levy * 100}% of your funds. Spend them first.` : b.power ? `Running costs ×${b.power}` : `Grant −${Math.round((1 - b.grant) * 100)}%`;
    $('budget').innerHTML = b ? `<b>${b.t}</b><p>${b.d}</p><p class="bad">${effect}</p><div class="timer"><i id="t-budget"></i></div>` : '';
    $('budget').hidden = !b;
  }
  if (b) $('t-budget').style.width = `${((s.budget.until - s.t) / b.secs) * 100}%`;
}

// What the last decision did to the money. Stays up for a few seconds, or until clicked.
let outcome = null;
const OUTCOME_MS = 7000;
G.bus.addEventListener('outcome', ({ detail }) => { outcome = { ...detail, until: performance.now() + OUTCOME_MS }; });

const stake = (v) => money(v).replace(' MCHF', 'M').replace(' BCHF', 'B');

let alertKey = '';
function renderAlerts() {
  if (outcome && performance.now() > outcome.until) outcome = null;
  const key = `${outcome?.until ?? ''}/${s.council?.q ?? ''}/${s.council?.until ?? ''}/${s.incident?.i ?? ''}/${s.incident?.until ?? ''}`;
  if (key !== alertKey) {
    alertKey = key;
    let html = '';
    if (outcome) {
      const good = outcome.amount >= 0;
      html += `<button class="alert outcome ${good ? 'won' : 'danger'}" data-dismiss title="Dismiss"><b class="amount ${good ? 'good' : 'bad'}">${good ? '+' : '−'}${money(Math.abs(outcome.amount))}</b><b>${outcome.title}</b><p>${outcome.text}</p></button>`;
    }
    if (s.incident) {
      const i = INCIDENTS[s.incident.i];
      html += `<div class="alert danger"><b>${i.t}</b><p>${i.d}</p><button class="btn" data-incident>${i.b}<span>+${stake(STAGES[s.stage].grant * 8)}</span></button><p class="else">Ignore it and the beam runs at 40% for 15 s.</p><div class="timer"><i id="t-incident"></i></div></div>`;
    }
    if (s.council) {
      const c = COUNCIL[s.council.q];
      const odds = (o) => {
        const { win, lose } = G.councilStakes(s, o), p = Math.round(o.p * 100);
        return o.p === 1 ? `<i class="good">+${stake(win)}</i> for sure` : `<i class="good">+${stake(win)}</i> ${p}%<br><i class="bad">−${stake(lose)}</i> ${100 - p}%`;
      };
      html += `<div class="alert"><b>Council meeting</b><p>${c.q}</p>${c.options.map((o, i) => `<button class="btn" data-council="${i}">${o.t}<span>${odds(o)}</span></button>`).join('')}<div class="timer"><i id="t-council"></i></div></div>`;
    }
    $('alerts').innerHTML = html;
  }
  if (s.incident) $('t-incident').style.width = `${((s.incident.until - s.t) / 14) * 100}%`;
  if (s.council) $('t-council').style.width = `${((s.council.until - s.t) / 40) * 100}%`;
}
$('alerts').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('dismiss' in b.dataset) outcome = null;
  else if ('incident' in b.dataset) G.resolveIncident(s);
  else G.answerCouncil(s, Number(b.dataset.council));
  render();
});

// ---------- analysis panel ----------
const plot = $('plot');
let anchor = null;
const MIN_WIDTH = 3;

function setWindow(a, b) {
  const an = s.analyses[s.active];
  if (!an || s.tools.autowin) return;
  let lo = Math.min(a, b), hi = Math.max(a, b);
  if (hi - lo < MIN_WIDTH - 1) { lo = Math.max(0, Math.min(G.BINS - MIN_WIDTH, lo - 1)); hi = lo + MIN_WIDTH - 1; }
  an.win = [Math.max(0, lo), Math.min(G.BINS - 1, hi)];
  renderAnalysis();
}
plot.addEventListener('pointerdown', (e) => { anchor = binAt(plot, e.clientX); plot.setPointerCapture(e.pointerId); setWindow(anchor, anchor); });
plot.addEventListener('pointermove', (e) => anchor !== null && setWindow(anchor, binAt(plot, e.clientX)));
for (const type of ['pointerup', 'pointercancel']) plot.addEventListener(type, () => { anchor = null; });
plot.addEventListener('keydown', (e) => {
  const an = s.analyses[s.active], step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!an || !step) return;
  e.preventDefault();
  const [a, b] = an.win;
  if (e.shiftKey) { if (b + step - a >= MIN_WIDTH - 1) setWindow(a, b + step); }
  else if (a + step >= 0 && b + step < G.BINS) setWindow(a + step, b + step);
});
$('cut').addEventListener('input', (e) => {
  const an = s.analyses[s.active];
  if (an && !s.tools.bdt) an.cut = Number(e.target.value);
  renderAnalysis();
});
$('claim').addEventListener('click', () => { G.claim(s); render(); });

function emptyText() {
  if (s.won) return 'The Standard Model is complete. There is nothing left to do except everything we do not understand.';
  if (DISCOVERIES.some((d) => !s.discovered[d.id] && !G.missingFor(s, d).length)) return 'The beam is on and nobody is looking. Pick an analysis under Research.';
  const next = DISCOVERIES.find((d) => !s.discovered[d.id]);
  return `Next up: ${G.describe(s, next).name}. You need ${G.missingFor(s, next).join(' and ')}. See Build.`;
}

function renderAnalysis() {
  const d = G.DISC[s.active], an = s.analyses[s.active];
  $('an-empty').hidden = !!d;
  $('an-body').hidden = !d;
  if (!d) { $('an-empty').textContent = emptyText(); return; }
  const capped = G.isCapped(s, d), { z } = G.activeStats(s);
  const hasCap = d.cap?.[STAGES[s.stage].id];
  $('an-name').textContent = `${G.describe(s, d).name}: ${G.describe(s, d).what}`;
  $('an-hint').textContent = capped
    ? (s.evidence[d.id] ? 'The HL-LHC has given all it has. For 5σ you need a bigger machine. A much bigger machine.' : 'The full HL-LHC dataset is in. Find the best window and publish your evidence.')
    : d.hint || (s.tools.autowin ? 'The macro is looking for the bump.' : 'Drag across the plot to set the signal window.');
  $('an-p').textContent = capped ? 'Dataset complete' : `Dataset ${Math.round(an.p * 100)}%`;
  $('an-bar').style.width = `${Math.min(100, an.p * 100)}%`;
  plot.classList.toggle('auto', !!s.tools.autowin);
  const cut = $('cut');
  cut.disabled = !!s.tools.bdt;
  if (Number(cut.value) !== an.cut) cut.value = an.cut;
  $('cut-note').textContent = s.tools.bdt ? '(set by the BDT)' : '';
  $('sig-z').textContent = `${Math.max(0, z).toFixed(1)}σ`;
  const bar = $('sig-bar');
  bar.style.width = `${Math.max(0, Math.min(100, (z / 7) * 100))}%`;
  bar.style.background = z >= 5 ? 'var(--green)' : z >= 3 ? 'var(--gold)' : 'var(--muted)';
  const claim = $('claim');
  const found = z >= 5 && !hasCap;
  claim.textContent = found ? 'Claim discovery' : z >= 3 ? (s.evidence[d.id] ? 'Evidence published' : 'Publish evidence') : 'Claim it anyway';
  claim.className = `btn primary ${found ? '' : z >= 3 ? 'evidence' : 'risky'}`;
  claim.disabled = s.t < an.cooldown || (!found && z >= 3 && !!s.evidence[d.id]);
  drawPlot(plot, d, an, `√s = ${STAGES[s.stage].energy}`);
}

// ---------- header ----------
function renderHeader() {
  const r = G.rates(s);
  $('st-funds').textContent = money(s.funding);
  $('st-net').textContent = `${r.net >= 0 ? '+' : '−'}${Math.abs(r.net).toFixed(2)}/s`;
  $('st-net').className = r.net >= 0 ? 'good' : 'bad';
  $('grant-value').textContent = `+${G.grantValue(s).toFixed(2)}`;
  $('st-coll').textContent = big(s.collisions);
  $('st-sm').textContent = `${known('particles').size + known('constants').size}/${PARTICLES.filter(Boolean).length + CONSTANTS.length}`;
  $('det-stage').textContent = STAGES[s.stage].name;
  $('det-energy').textContent = s.crisis ? `standby until ${money(G.restartCost(s))}` : s.t < s.slowUntil ? 'recovering' : STAGES[s.stage].energy;
}
function renderBeamline() {
  $('beamline').innerHTML = STAGES.map((st, i) => `<li class="${i < s.stage ? 'on' : i === s.stage ? 'now' : ''}">${st.short}</li>`).join('');
}

function render() {
  renderHeader();
  renderSidebar();
  renderBudget();
  renderAlerts();
  renderAnalysis();
}

$('grant').addEventListener('click', () => { G.writeGrant(s); renderHeader(); });

// ---------- dialogs ----------
const modal = $('modal');
function openModal(html, cls = '') {
  modal.className = cls;
  modal.innerHTML = html;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
modal.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.guess) reveal(...pending, G.guess(s, pending[0].id, Number(b.dataset.guess)));
  else if (b.dataset.do === 'restart') restart();
  else if (b.dataset.do === 'copy') {
    navigator.clipboard?.writeText(`I was a proton and I made HH → bbττ in ${clock(s.t)}, with ${s.retractions} retraction${s.retractions === 1 ? '' : 's'} and ${money(s.spent)} of public money. ${location.origin}${location.pathname}`)
      .then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copy failed'; });
  } else modal.close();
});

const unlockedBy = (id) => [
  ...STAGES.filter((x) => x.req?.includes(id)).map((x) => x.name),
  ...PARTS.flatMap((p) => p.reqs.flatMap((r, i) => (r.includes(id) ? [G.partName(s, p) + (i ? ` Lv ${i + 1}` : '')] : []))),
  ...TOOLS.filter((t) => t.req.includes(id)).map((t) => t.name),
];

const foundChips = (d, particles) => [
  ...(particles ? PARTICLES.filter((p) => p && d.particles.includes(p.id)).map((p) => `<span><b>${sym(p.sym)}</b>${p.name}</span>`) : []),
  ...CONSTANTS.filter((c) => d.constants.includes(c.id)).map((c) => `<span><b>${sym(c.sym)}</b>${c.value}</span>`),
].join('');

// A discovery is two dialogs: first guess what it is, then find out.
let pending = null; // [discovery, significance] while the guess is open
function askGuess(d, z) {
  pending = [d, z];
  const options = d.guess.options.map((text, i) => ({ text, i, r: Math.random() })).sort((a, b) => a.r - b.r);
  openModal(`<p class="meta">${z.toFixed(1)}σ. It is real, and nobody knows what it is.</p><h2 tabindex="-1" autofocus>${d.guess.ask}</h2>
    <ul class="clues">${d.guess.clues.map((c) => `<li>${c}</li>`).join('')}</ul>
    <div class="guesses">${options.map((o) => `<button class="btn" data-guess="${o.i}">${o.text}</button>`).join('')}</div>
    <p class="meta">Get it right for +${money(d.reward * G.GUESS_BONUS)}. Get it wrong and we never speak of it.</p>`);
}

function reveal(d, z, right) {
  pending = null;
  const unlocks = unlockedBy(d.id), chips = foundChips(d, false), { hero } = d;
  const verdict = right ? `You called it. +${money(d.reward * G.GUESS_BONUS)}` : right === false ? 'Not quite. The press release says you knew all along.' : '';
  openModal(`<div class="stage-light ${hero.group}"><canvas id="burst" aria-hidden="true"></canvas>
      <i class="ring"></i><i class="ring late"></i><span class="unknown-sym" aria-hidden="true">?</span>
      <div class="hero"><b class="${hero.sym.length > 3 ? 'long' : ''}">${hero.sym}</b><span>${hero.name}</span></div></div>
    <div class="told"><div>
      ${verdict ? `<p class="verdict ${right ? 'good' : ''}">${verdict}</p>` : ''}
      <h2>${d.name}</h2><p class="meta">${d.title}, ${z.toFixed(1)}σ. In the real world: ${d.year}.</p><p>${d.text}</p>
      ${chips ? `<div class="found">${chips}</div>` : ''}
      ${unlocks.length ? `<p class="meta">The Council will now consider: ${unlocks.join(', ')}.</p>` : ''}
    </div><div class="chart">${smChart([...d.particles, ...(d.composites || [])])}</div></div>
    <div class="actions"><button class="btn primary" autofocus>Publish, +${money(d.reward)}</button></div>`, 'reveal');
  modal.querySelector('.actions button').focus({ preventScroll: true });
  playBurst($('burst'), calm);
}

G.bus.addEventListener('discovery', ({ detail: { d, z } }) => {
  if (d.id === 'hh') {
    openModal(`<canvas id="final" role="img" aria-label="Event display with two b-jets, two taus and missing energy"></canvas>
      <h2>CMS has seen you</h2><p class="meta">${d.title}, ${z.toFixed(1)}σ</p><p>${d.text}</p>
      <p>It took ${clock(s.t)}, ${money(s.spent)}, ${s.retractions === 1 ? 'one retraction' : `${s.retractions || 'no'} retractions`} and one proton. You did not survive the collision, but you are in the author list. Somewhere around position 2,900.</p>
      <div class="found">${foundChips(d, true)}</div>
      <div class="actions"><button class="btn primary" autofocus>Keep looking around</button><button class="btn" data-do="copy">Copy result</button><button class="btn" data-do="restart">Be another proton</button></div>`, 'win');
    drawDetector($('final'), s.stage, s.parts, [finalEvent()], 0);
  } else if (d.guess) askGuess(d, z);
  else reveal(d, z);
  save();
});
modal.addEventListener('cancel', (e) => { // Esc skips the guess, not the answer
  if (!pending) return;
  e.preventDefault();
  reveal(...pending);
});
$('open-sm').addEventListener('click', () => openModal(`<h2>The Standard Model, so far</h2>
  <p class="meta">${known('particles').size === PARTICLES.filter(Boolean).length ? 'Everything is made of this. Nothing is blank. Gravity sends its regards.' : 'Everything is made of this. You fill in the blanks.'}</p>${smChart()}
  <div class="actions"><button class="btn primary" autofocus>Back to work</button></div>`, 'chart-only'));
modal.addEventListener('close', () => {
  pending = null;
  if (modal.className === 'chart-only') return;
  const ready = DISCOVERIES.some((d) => !s.discovered[d.id] && !G.missingFor(s, d).length);
  if (!s.active) showTab(ready || s.won ? 'research' : 'build');
  render();
});
G.bus.addEventListener('evidence', ({ detail: { d } }) => {
  if (d.id !== 'hh') return;
  openModal(`<h2>Evidence for two Higgs bosons</h2><p class="meta">Above 3σ, below 5σ</p>
    <p>The HL-LHC has run for a decade and this is all it can say: probably. To be sure you need more energy, and for that you need a 91 km tunnel under Geneva, a lake and several political careers.</p>
    <p>The good news is that the Council will now look at the Future Circular Collider. The bad news is the price.</p>
    <div class="actions"><button class="btn primary" autofocus>Ask for the FCC</button></div>`);
});
G.bus.addEventListener('retraction', ({ detail: { z } }) => {
  openModal(`<h2>Retracted</h2><p>You announced a discovery at ${Math.max(0, z).toFixed(1)}σ. It went away. The press release did not.</p>
    <p class="meta">3σ is evidence, 5σ is a discovery. Anything less is a Tuesday.</p>
    <div class="actions"><button class="btn primary" autofocus>Apologise</button></div>`);
});
G.bus.addEventListener('stage', renderBeamline);

// ---------- loops ----------
let last = performance.now(), sinceSave = 0;
setInterval(() => {
  const now = performance.now();
  let dt = Math.min(60, (now - last) / 1000) * speed;
  last = now;
  if (document.hidden) { // keep idling in a background tab, but do not spring anything on the player
    s.next.incident = Math.max(s.next.incident, s.t + 15);
    s.next.council = Math.max(s.next.council, s.t + 15);
    s.next.budget = Math.max(s.next.budget, s.t + 15);
  }
  // Reading a card pauses the machine.
  while (dt > 0 && !modal.open) { G.tick(s, Math.min(dt, 0.25)); dt -= 0.25; }
  if (!modal.open) render();
  if ((sinceSave += 0.1) > 5) { sinceSave = 0; save(); }
}, 100);
document.addEventListener('visibilitychange', () => document.hidden && save());

let events = [], nextEvent = 0;
function frame(ms) {
  const now = ms / 1000;
  if (now > nextEvent && !modal.open) {
    const rate = (s.crisis ? 0.5 : 1.6 + s.stage * 0.5) * (calm ? 0.3 : 1);
    nextEvent = now + 1 / rate;
    events.push(makeEvent(s.stage, s.active, now));
  }
  events = events.filter((e) => now - e.t < e.life);
  drawDetector($('det'), s.stage, s.parts, events, now);
  requestAnimationFrame(frame);
}

renderBeamline();
showTab('research');
render();
requestAnimationFrame(frame);
if (!loaded) {
  openModal(`<h2>You are a proton</h2>
    <p>There are about 10⁸⁰ of you. None of them has ever amounted to much, but you have a goal: collide so perfectly that you make <b>two Higgs bosons at once</b>, have them decay to bbττ, and get noticed by the CMS detector.</p>
    <p>The odds are roughly one in thirty trillion. First you will have to discover the entire Standard Model, build the detector, and explain to a committee why any of this is worth the money.</p>
    <div class="actions"><button class="btn primary" autofocus>Open the valve</button></div>`);
}
