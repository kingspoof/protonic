// The event display. Fixed-target machines are drawn from the side, colliders down the beam pipe.
import { STAGES } from './data.js';

const COL = { pi: '#35f0ff', e: '#3dff9e', gamma: '#3dff9e', mu: '#ff4d6d', n: '#5b8cff', b: '#ff8fab', tau: '#c77dff', signal: '#ffd166' };
// How far out each particle gets, as a fraction of the detector radius.
const REACH = { gamma: 0.37, e: 0.37, pi: 0.53, n: 0.53, b: 0.53, tau: 0.53, mu: 0.97 };
// What the signal of each analysis looks like.
const SIGNATURE = {
  proton: ['pi'], quarks: ['e', 'pi'], pion: ['gamma', 'gamma'], kaon: ['pi', 'pi'], charm: ['mu', 'mu'], upsilon: ['mu', 'mu'],
  gluon: ['jet', 'jet', 'jet'], w: ['e', 'met'], z: ['mu', 'mu'], ztt: ['tau', 'tau'], top: ['b', 'b', 'mu', 'jet', 'jet'],
  ckm: ['mu', 'mu', 'pi', 'pi'], higgs: ['gamma', 'gamma'], htt: ['tau', 'tau'], hbb: ['b', 'b', 'mu', 'mu'], hh: ['b', 'b', 'tau', 'tau', 'met'],
};
const rand = (a, b) => a + Math.random() * (b - a);

function track(kind, phi, pt, extra) {
  return { kind, phi, pt, q: kind === 'gamma' || kind === 'n' ? 0 : Math.random() < 0.5 ? -1 : 1, ...extra };
}

function cone(kind, phi, n, spread, extra) {
  return Array.from({ length: n }, () => track(kind, phi + rand(-spread, spread), rand(3, 14), extra));
}

function expand(signature, start, extra) {
  const step = (2 * Math.PI) / signature.length;
  return signature.flatMap((k, i) => {
    const phi = start + i * step + (extra.fixed ? 0 : rand(-0.25, 0.25));
    const label = extra.labels ? { label: { b: 'b-jet', tau: 'τ', met: 'missing energy' }[k] } : {};
    if (k === 'jet') return cone('pi', phi, 6, 0.16, { signal: true });
    if (k === 'b') return [...cone('b', phi, 7, 0.15, { signal: true }), track('n', phi, 12, { signal: true, ...label })];
    if (k === 'tau') return [...cone('tau', phi, 3, 0.035, { signal: true }), track('gamma', phi, 12, { signal: true, ...label })];
    if (k === 'met') return [{ kind: 'met', phi, pt: 10, q: 0, signal: true, ...label }];
    return [track(k, phi, rand(12, 20), { signal: true })];
  });
}

export function makeEvent(stageIndex, analysis, now) {
  const n = 2 + stageIndex * 3 + Math.floor(rand(0, 4));
  const kinds = ['pi', 'pi', 'pi', 'gamma', 'n', 'pi', 'e'];
  const tracks = Array.from({ length: n }, () => track(kinds[Math.floor(rand(0, kinds.length))], rand(0, 2 * Math.PI), rand(0.9, 5)));
  const signal = analysis && Math.random() < 0.22;
  if (signal) tracks.push(...expand(SIGNATURE[analysis], rand(0, 2 * Math.PI), {}));
  return { t: now, life: signal ? 1.7 : 1, tracks };
}

export const finalEvent = () => ({ t: -10, life: Infinity, tracks: [
  ...Array.from({ length: 26 }, () => track('pi', rand(0, 2 * Math.PI), rand(0.8, 2))),
  ...expand(SIGNATURE.hh, -2.6, { labels: true, fixed: true }),
] });

function strokePath(ctx, points, color, alpha, width, dash) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash || []);
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

// ---------- collider ----------
function ring(ctx, cx, cy, r0, r1, n, color, alpha) {
  const gap = 0.012;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI + gap, b = ((i + 1) / n) * 2 * Math.PI - gap;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, a, b);
    ctx.arc(cx, cy, r0, b, a, true);
    ctx.closePath();
    ctx.globalAlpha = alpha; ctx.fill();
    ctx.globalAlpha = alpha * 3; ctx.lineWidth = 0.6; ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function circle(ctx, cx, cy, r, color, alpha, width) {
  ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawCollider(ctx, w, h, parts, events, now) {
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 8;
  if (parts.tracker) {
    const layers = 3 + parts.tracker * 2;
    for (let i = 0; i < layers; i++) circle(ctx, cx, cy, R * (0.07 + (0.2 * i) / (layers - 1)), COL.pi, 0.22, 1);
  }
  if (parts.btag) for (const r of [0.03, 0.045, 0.06]) circle(ctx, cx, cy, R * r, COL.b, 0.5, 1);
  if (parts.timing) circle(ctx, cx, cy, R * 0.29, '#f4f1de', 0.6, 1.5);
  if (parts.ecal) ring(ctx, cx, cy, R * 0.31, R * 0.38, 36 + parts.ecal * 18, COL.gamma, 0.09);
  if (parts.hcal) ring(ctx, cx, cy, R * 0.4, R * 0.54, 24 + parts.hcal * 12, COL.n, 0.09);
  if (parts.magnet) { circle(ctx, cx, cy, R * 0.58, '#8ab4ff', 0.55, 4); circle(ctx, cx, cy, R * 0.58, '#8ab4ff', 0.12, 10); }
  if (parts.muon) for (const r of parts.muon > 1 ? [0.66, 0.76, 0.86, 0.96] : [0.7, 0.9]) ring(ctx, cx, cy, R * (r - 0.03), R * r, 12, COL.mu, 0.1);

  const bend = parts.magnet ? 1.5 : 0;
  const at = (tr, r) => {
    // Beyond the solenoid the field is returned through the iron, so muons bend back.
    const inside = Math.min(r, 0.58), outside = Math.max(0, r - 0.58);
    const phi = tr.phi + (tr.q * bend * (inside - 0.6 * outside)) / tr.pt;
    return [cx + R * r * Math.cos(phi), cy + R * r * Math.sin(phi)];
  };
  for (const ev of events) {
    const age = now - ev.t;
    const fade = ev.life === Infinity ? 1 : Math.max(0, 1 - age / ev.life);
    const grow = Math.min(1, age / 0.22);
    for (const tr of ev.tracks) {
      const color = COL[tr.kind];
      if (tr.kind === 'met') {
        const end = at(tr, 0.6 * grow);
        strokePath(ctx, [[cx, cy], end], '#ffffff', fade * 0.8, 2, [7, 6]);
        if (tr.label) label(ctx, at(tr, 0.7), tr.label, '#ffffff');
        continue;
      }
      const end = REACH[tr.kind] * grow;
      const pts = Array.from({ length: 15 }, (_, i) => at(tr, (end * i) / 14));
      const neutral = tr.kind === 'gamma' || tr.kind === 'n';
      const seen = neutral ? 0.25 : parts.tracker ? 0.8 : 0.3;
      strokePath(ctx, pts, color, fade * seen * (tr.signal ? 1 : 0.55), tr.signal ? 2 : 1, neutral ? [3, 4] : null);
      if (grow < 1) continue;
      const deposit = (r, len, col, on) => on && strokePath(ctx, [at(tr, r), at(tr, r + len)], col, fade * (tr.signal ? 1 : 0.6), tr.signal ? 5 : 3);
      const size = Math.min(1, tr.pt / 12);
      if (tr.kind === 'gamma' || tr.kind === 'e') deposit(0.31, 0.03 + 0.14 * size, COL.gamma, parts.ecal);
      else if (tr.kind !== 'mu') deposit(0.4, 0.03 + 0.12 * size, COL.n, parts.hcal);
      else if (parts.muon) {
        ctx.globalAlpha = fade; ctx.fillStyle = color;
        for (const r of [0.69, 0.89]) { const [x, y] = at(tr, r); ctx.fillRect(x - 3, y - 3, 6, 6); }
        ctx.globalAlpha = 1;
      }
      if (tr.label) label(ctx, at(tr, 0.68), tr.label, tr.label === 'τ' ? COL.tau : COL.b);
    }
  }
}

function label(ctx, [x, y], text, color) {
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5; ctx.strokeStyle = '#070a12'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

// ---------- fixed target ----------
function drawFixedTarget(ctx, w, h, stage, parts, events, now) {
  const cy = h / 2, xt = w * 0.24, X = (r) => xt + (w * 0.94 - xt) * r;
  const plate = (r, width, height, color, alpha) => {
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 1;
    const x = X(r), H = h * height;
    ctx.globalAlpha = alpha; ctx.fillRect(x, cy - H / 2, width, H);
    ctx.globalAlpha = 0.7; ctx.strokeRect(x, cy - H / 2, width, H);
    ctx.globalAlpha = 1;
  };
  strokePath(ctx, [[0, cy], [xt, cy]], '#ffffff', 0.18, 1);
  for (let i = 0; i < 5 + stage * 5; i++) {
    const x = ((now * (0.5 + stage * 0.5) + i / (5 + stage * 5)) % 1) * xt;
    ctx.fillStyle = i ? '#7d8bab' : COL.signal;
    ctx.beginPath(); ctx.arc(x, cy + (i ? Math.sin(i * 7) * 4 : 0), i ? 2 : 3.5, 0, 7); ctx.fill();
    if (!i && x > 16) { ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('you', x, cy - 12); }
  }
  plate(-0.005, 6, 0.16, '#c9d3e8', 0.35);
  if (parts.magnet) { plate(0.4, w * 0.05, 0.94, '#8ab4ff', 0.07); }
  plate(parts.tracker || parts.ecal ? 0.07 : 0.4, 9, parts.tracker || parts.ecal ? 0.2 : 0.22, COL.signal, 0.25);
  if (parts.tracker) for (let i = 0; i < 2 + parts.tracker * 2; i++) plate(0.14 + (0.22 * i) / (1 + parts.tracker * 2), 2, 0.5, COL.pi, 0.2);
  if (parts.ecal) plate(0.52, w * 0.035, 0.68, COL.gamma, 0.12);
  if (parts.hcal) plate(0.62, w * 0.06, 0.78, COL.n, 0.12);
  if (parts.muon) for (const r of [0.8, 0.88, 0.96]) plate(r, 5, 0.9, COL.mu, 0.2);

  const stop = { gamma: 0.54, e: 0.54, pi: 0.66, n: 0.66, mu: 1, b: 0.66, tau: 0.66, met: 1 };
  for (const ev of events) {
    const age = now - ev.t, fade = Math.max(0, 1 - age / ev.life), grow = Math.min(1, age / 0.25);
    for (const tr of ev.tracks) {
      const slope = Math.sin(tr.phi) * (tr.signal ? 0.3 : 0.38);
      const kick = parts.magnet ? (tr.q * 0.35) / Math.max(1.5, tr.pt) : 0;
      const at = (r) => { const len = X(r) - xt; return [X(r), cy + slope * len + kick * Math.max(0, X(r) - X(0.42))]; };
      const end = stop[tr.kind] * grow;
      const neutral = !tr.q;
      strokePath(ctx, [at(0), at(Math.min(end, 0.42)), at(end)], COL[tr.kind] || '#fff', fade * (neutral ? 0.35 : parts.tracker ? 0.75 : 0.35), tr.signal ? 2 : 1, neutral ? [3, 4] : null);
      if (!parts.tracker && grow === 1 && Math.abs(slope) < 0.26) {
        const [x, y] = at(0.41);
        ctx.globalAlpha = fade * 0.8; ctx.fillStyle = COL.signal;
        if (Math.abs(y - cy) < h * 0.11) { ctx.beginPath(); ctx.arc(x, y, 6 * fade + 2, 0, 7); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
      if (grow === 1 && ((stop[tr.kind] === 0.54 && parts.ecal) || (stop[tr.kind] === 0.66 && parts.hcal))) {
        const [x, y] = at(stop[tr.kind]);
        ctx.globalAlpha = fade; ctx.fillStyle = COL[tr.kind]; ctx.fillRect(x - 5, y - 4, 12, 8); ctx.globalAlpha = 1;
      }
    }
  }
}

export function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export function drawDetector(canvas, stageIndex, parts, events, now) {
  const { ctx, w, h } = fitCanvas(canvas);
  if (w < 20 || h < 20) return;
  if (stageIndex < STAGES.findIndex((s) => s.id === 'sps')) drawFixedTarget(ctx, w, h, stageIndex, parts, events, now);
  else drawCollider(ctx, w, h, parts, events, now);
}
