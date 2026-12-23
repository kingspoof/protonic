// The bump-hunt plot: data points with a background fit on top, data minus background below.
import { BINS, effSignal, effBackground } from './sim.js';
import { fitCanvas } from './detector.js';

const PAD = { l: 54, r: 12, t: 22, b: 34 };
const FONT = '12px system-ui, sans-serif';

export function binAt(canvas, clientX) {
  const box = canvas.getBoundingClientRect();
  const f = (clientX - box.left - PAD.l) / (box.width - PAD.l - PAD.r);
  return Math.max(0, Math.min(BINS - 1, Math.floor(f * BINS)));
}

function niceStep(span, count) {
  const raw = span / count, mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
}
const short = (v) => (Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : `${+v.toPrecision(3)}`);

export function drawPlot(canvas, d, an, energy) {
  const { ctx, w, h } = fitCanvas(canvas);
  if (w < 120 || h < 90) return;
  const es = effSignal(an.cut), eb = effBackground(an.cut);
  const data = an.S.map((v, i) => v * es + an.B[i] * eb);
  const fit = an.meanB.map((v) => v * eb);
  const diff = data.map((v, i) => v - fit[i]);
  const err = data.map((v) => Math.sqrt(Math.max(1, v)));

  const x = (i) => PAD.l + (i / BINS) * (w - PAD.l - PAD.r);
  const bottom = h - PAD.b;
  const split = PAD.t + (bottom - PAD.t) * 0.56;
  const max = Math.max(5, ...data) * 1.12;
  const span = Math.max(4, ...diff.map((v, i) => Math.abs(v) + err[i])) * 1.08;
  const y1 = (v) => split - (v / max) * (split - PAD.t);
  const mid = (split + 12 + bottom) / 2;
  const y2 = (v) => mid - (v / span) * ((bottom - split - 12) / 2);

  const [i0, i1] = an.win;
  ctx.fillStyle = 'rgb(255 209 102 / 0.13)';
  ctx.fillRect(x(i0), PAD.t, x(i1 + 1) - x(i0), bottom - PAD.t);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(x(i0) - 1, PAD.t, 2, bottom - PAD.t);
  ctx.fillRect(x(i1 + 1) - 1, PAD.t, 2, bottom - PAD.t);

  ctx.strokeStyle = '#33405f'; ctx.lineWidth = 1;
  ctx.strokeRect(PAD.l, PAD.t, w - PAD.l - PAD.r, split - PAD.t);
  ctx.strokeRect(PAD.l, split + 12, w - PAD.l - PAD.r, bottom - split - 12);

  ctx.font = FONT; ctx.fillStyle = '#93a0ba'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
  const step = niceStep(max, 3);
  for (let v = 0; v < max * 0.97; v += step) ctx.fillText(short(v), PAD.l - 7, y1(v));
  const half = niceStep(span, 2.6);
  for (const v of half < span ? [-half, 0, half] : [0]) ctx.fillText(short(v), PAD.l - 7, y2(v));

  const [lo, hi] = d.range;
  const xs = niceStep(hi - lo, w > 500 ? 8 : 4);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let v = Math.ceil(lo / xs - 1e-9) * xs; v <= hi + 1e-9; v += xs) {
    const px = PAD.l + ((v - lo) / (hi - lo)) * (w - PAD.l - PAD.r);
    if (px < w - 110) ctx.fillText(String(+v.toFixed(3)), px, bottom + 5);
    ctx.fillRect(px, bottom - 4, 1, 4);
  }
  ctx.textAlign = 'right';
  ctx.fillText(d.xlabel, w - PAD.r, bottom + 18);
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(energy, w - PAD.r, PAD.t - 7);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e9f6'; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('PROTONIC', PAD.l, PAD.t - 7);
  const wide = ctx.measureText('PROTONIC ').width;
  ctx.font = 'italic 12px system-ui, sans-serif'; ctx.fillText('Preliminary', PAD.l + wide, PAD.t - 7);

  ctx.setLineDash([5, 4]); ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  fit.forEach((v, i) => (i ? ctx.lineTo(x(i + 0.5), y1(v)) : ctx.moveTo(x(0.5), y1(v))));
  ctx.moveTo(PAD.l, y2(0)); ctx.lineTo(w - PAD.r, y2(0));
  ctx.stroke(); ctx.setLineDash([]);

  ctx.strokeStyle = ctx.fillStyle = '#e2e9f6'; ctx.lineWidth = 1;
  for (let i = 0; i < BINS; i++) {
    const px = x(i + 0.5);
    for (const [scale, v] of [[y1, data[i]], [y2, diff[i]]]) {
      ctx.beginPath(); ctx.moveTo(px, scale(v - err[i])); ctx.lineTo(px, scale(v + err[i])); ctx.stroke();
      ctx.beginPath(); ctx.arc(px, scale(v), 2.2, 0, 7); ctx.fill();
    }
  }
  ctx.font = FONT; ctx.fillStyle = '#93a0ba'; ctx.textBaseline = 'top'; ctx.textAlign = 'right';
  ctx.fillText('data − background', w - PAD.r - 6, split + 17);
}
