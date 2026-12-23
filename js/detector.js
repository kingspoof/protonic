// The event display: a cutaway of the detector in perspective, with the collisions drawn on top.
// Fixed-target machines stand in a row along the beam, colliders are a barrel with a wedge removed.
import { STAGES } from './data.js';
import { makeCamera, solid, box, rings, polar } from './scene.js';

const COL = { pi: '#35f0ff', e: '#3dff9e', gamma: '#3dff9e', mu: '#ff4d6d', n: '#5b8cff', b: '#ff8fab', tau: '#c77dff', signal: '#ffd166' };
// How far out each particle gets, as a fraction of the detector radius.
const REACH = { gamma: 0.37, e: 0.37, pi: 0.53, n: 0.53, b: 0.53, tau: 0.53, mu: 0.97 };
// What the signal of each analysis looks like.
const SIGNATURE = {
  proton: ['pi'], quarks: ['e', 'pi'], pion: ['gamma', 'gamma'], kaon: ['pi', 'pi'], charm: ['mu', 'mu'], upsilon: ['mu', 'mu'],
  gluon: ['jet', 'jet', 'jet'], w: ['e', 'met'], z: ['mu', 'mu'], ztt: ['tau', 'tau'], top: ['b', 'b', 'mu', 'jet', 'jet'],
  ckm: ['mu', 'mu', 'pi', 'pi'], higgs: ['gamma', 'gamma'], htt: ['tau', 'tau'], hbb: ['b', 'b', 'mu', 'mu'], hh: ['b', 'b', 'tau', 'tau', 'met'],
  bump1: ['gamma', 'gamma'], // the wrong theory that looks right for a while
};
const rand = (a, b) => a + Math.random() * (b - a);

// `slope` is how far a track leans along the beam. Most lean forward, into the open half of the drawing.
const lean = () => rand(-0.45, 1.05);
function track(kind, phi, pt, extra) {
  return { kind, phi, pt, slope: lean(), q: kind === 'gamma' || kind === 'n' ? 0 : Math.random() < 0.5 ? -1 : 1, ...extra };
}

function cone(kind, phi, n, spread, extra) {
  return Array.from({ length: n }, () => track(kind, phi + rand(-spread, spread), rand(3, 14), { ...extra, slope: extra.slope + rand(-spread, spread) }));
}

function expand(signature, start, extra) {
  const step = (2 * Math.PI) / signature.length;
  return signature.flatMap((k, i) => {
    const phi = start + i * step + (extra.fixed ? 0 : rand(-0.25, 0.25));
    const label = extra.labels ? { label: { b: 'b-jet', tau: 'τ', met: 'missing energy' }[k] } : {};
    const signal = { signal: true, slope: extra.fixed ? 0.25 : lean() };
    if (k === 'jet') return cone('pi', phi, 6, 0.16, signal);
    if (k === 'b') return [...cone('b', phi, 7, 0.15, signal), track('n', phi, 12, { ...signal, ...label })];
    if (k === 'tau') return [...cone('tau', phi, 3, 0.035, signal), track('gamma', phi, 12, { ...signal, ...label })];
    if (k === 'met') return [{ kind: 'met', phi, pt: 10, q: 0, ...signal, ...label }];
    return [track(k, phi, rand(12, 20), signal)];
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

const TAU = 2 * Math.PI;
const SILVER = '#cdd8ee', STEEL = '#e0213f', COPPER = '#ff9a4d', COIL = '#8ab4ff';
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

function glow(ctx, [x, y], r, color, alpha) {
  if (alpha <= 0 || r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, color); g.addColorStop(1, 'transparent');
  ctx.globalAlpha = alpha; ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.globalAlpha = 1;
}

function beamTrack(ctx, points, color, alpha, bright, dash) {
  if (bright) strokePath(ctx, points, color, alpha * 0.28, 7);
  strokePath(ctx, points, color, alpha, bright ? 2.2 : 1.1, dash);
}

function floor(ctx, cam, y, [x0, x1], [z0, z1], step) {
  for (let x = x0; x <= x1 + 1e-6; x += step) strokePath(ctx, [cam.project([x, y, z0]), cam.project([x, y, z1])], COIL, 0.09, 1);
  for (let z = z0; z <= z1 + 1e-6; z += step) strokePath(ctx, [cam.project([x0, y, z]), cam.project([x1, y, z])], COIL, 0.09, 1);
}

// Somebody has to stand next to it, or nobody believes the size.
function person(ctx, cam, [x, y, z], height) {
  const [px, py] = cam.project([x, y, z]), h = py - cam.project([x, y + height, z])[1];
  ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#ffd166'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(px, py - h * 0.9, h * 0.1, 0, TAU); ctx.fill();
  const limb = (pts, width) => strokePath(ctx, pts.map(([a, b]) => [px + a * h, py - b * h]), '#ffd166', 1, width * h);
  limb([[0, 0.7], [0, 0.45]], 0.2);
  limb([[-0.03, 0.42], [-0.07, 0.04]], 0.085); limb([[0.03, 0.42], [0.08, 0.04]], 0.085);
  limb([[-0.1, 0.72], [-0.16, 0.45]], 0.065); limb([[0.1, 0.72], [0.2, 0.55], [0.26, 0.7]], 0.065);
  ctx.lineCap = 'butt';
}

function callouts(ctx, cam, list, x, top, gap) {
  ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  list.forEach(([text, color, anchor], i) => {
    const y = top + i * gap, [ax, ay] = cam.project(anchor), from = x + ctx.measureText(text).width + 8;
    strokePath(ctx, [[from, y], [from + 14, y], [ax, ay]], color, 0.6, 1);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(ax, ay, 2.5, 0, TAU); ctx.fill();
    ctx.fillText(text, x, y);
  });
}

// ---------- collider ----------
// The barrel is whole behind CUT. In front of it the wedges facing the camera are removed, to show the inside.
const CUT = -0.48, FLOOR = -1.16;
const open = (wedge) => wedge < 3 || wedge > 6;
const RACKS = [[-1.35, -1.25], [-1.35, -0.8], [-1.35, -0.35]];

function colliderCamera(w, h, closeUp) {
  const wide = w / h > 1.5;
  if (closeUp) return makeCamera({ azimuth: 0.85, elevation: 0.33, distance: 7.5, target: [0, 0, 0], fit: [-0.62, 0.62].flatMap((y) => [[0, y, -0.6], [0, y, 0.75]]), box: [0, h * 0.06, w, h * 0.88] });
  const fit = [-1, 1].flatMap((x) => [[x * 0.85, 0.85, -1.2], [x * 0.85, -1.2, -1.2], [x * 0.85, 0.85, 1.3], [x * 0.85, -1.2, 1.3]]);
  return makeCamera({ azimuth: wide ? 0.92 : 0.75, elevation: 0.33, distance: 7.5, target: [0, 0, 0], fit, box: wide ? [w * 0.12, 4, w * 0.8, h - 8] : [6, 50, w - 12, h - 56] });
}

function barrel(parts, z0, z1) {
  const p = [];
  const add = (r0, r1, a, b, mat) => { if (Math.min(b, z1) > Math.max(a, z0)) p.push({ r0, r1, z0: Math.max(a, z0), z1: Math.min(b, z1), ...mat }); };
  add(0.014, 0.022, -9, 9, { color: SILVER, line: 0, split: 1 });
  if (parts.btag) for (const r of [0.034, 0.05]) add(r, r + 0.005, -0.4, 0.4, { color: COL.b, split: 2, glow: 1.3, grid: [1, 1, 4] });
  if (parts.tracker) {
    const layers = 2 + parts.tracker;
    for (let i = 0; i < layers; i++) {
      const r = 0.085 + (0.185 * i) / (layers - 1);
      add(r, r + 0.008, -0.6, 0.6, { color: COL.pi, split: i > 1 ? 2 : 1, glow: 0.95, line: 0.62, grid: [1, 1, 6] });
    }
  }
  if (parts.timing) add(0.284, 0.296, -0.62, 0.62, { color: '#f4f1de', split: 2, glow: 1.4, grid: [1, 2, 8] });
  if (parts.ecal) add(0.31, 0.385, -0.64, 0.64, { color: COL.gamma, split: 2 + parts.ecal, line: 0.75, grid: [1, 1, 4 + 3 * parts.ecal] });
  if (parts.hcal) add(0.4, 0.535, -0.64, 0.64, { color: COL.n, split: 1 + parts.hcal, glow: 1.15, grid: [2 * parts.hcal, 1, 3 + 2 * parts.hcal] });
  if (parts.magnet) {
    add(0.56, 0.63, -0.95, 0.95, { color: SILVER, split: 3, glow: 1.15, line: 0 });
    add(0.635, 0.642, -0.93, 0.93, { color: COIL, split: 3, glow: 1.6, line: 0 });
  }
  // Muon stations sit between layers of the steel that returns the magnetic field.
  const stations = !parts.muon ? [] : parts.muon > 1 ? [0.665, 0.765, 0.865, 0.96] : [0.665, 0.865];
  if (parts.magnet) for (const r of [0.705, 0.805, 0.905]) add(r, r + 0.05, -1, 1, { color: STEEL, glow: 1.15, line: 0.75 });
  for (const r of stations) add(r, r + 0.032, -0.98, 0.98, { color: SILVER, glow: 1.05, pad: 0.035, grid: [1, 2, 2] });
  return p;
}

function endcap(parts) {
  const slabs = [];
  if (parts.magnet) slabs.push([{ r0: 0.2, r1: 0.95, z0: 1.03, z1: 1.1, color: STEEL, glow: 1.15 }]);
  if (parts.muon > 1) {
    const petals = (z) => [{ r0: 0.2, r1: 0.55, z0: z, z1: z + 0.035, color: SILVER, split: 1, pad: 0.02 }, { r0: 0.57, r1: 0.98, z0: z, z1: z + 0.035, color: SILVER, split: 2, pad: 0.012 }];
    slabs.push(petals(1.125), [{ r0: 0.22, r1: 0.95, z0: 1.19, z1: 1.26, color: STEEL, glow: 1.15 }], petals(1.285), [{ r0: 0.24, r1: 0.95, z0: 1.35, z1: 1.4, color: STEEL, glow: 1.15 }], petals(1.42));
  }
  return slabs;
}

function ghost(ctx, cam, r) { // the part the Council has not paid for yet
  strokePath(ctx, range(61, (i) => cam.project(polar(r, (i / 60) * TAU, CUT))), COIL, 0.4, 1, [3, 5]);
}

function colliderScene(ctx, w, h, stage, parts, captions) {
  const cam = colliderCamera(w, h, !captions);
  floor(ctx, cam, FLOOR, [-3.2, 3.2], [-3.2, 3.2], 0.4);
  const pipe = { r0: 0.012, r1: 0.024, color: SILVER, line: 0 };
  rings(ctx, cam, [{ ...pipe, z0: -5, z1: -1.5 }]);
  const mirrored = endcap(parts).map((slab) => slab.map((p) => ({ ...p, z0: -p.z1, z1: -p.z0 }))).reverse();
  for (const slab of mirrored) rings(ctx, cam, slab);
  for (const z of [-0.8, 0.8]) for (const x of [-0.45, 0.45]) box(ctx, cam, [x - 0.12, x + 0.12], [FLOOR, -0.8], [z - 0.1, z + 0.1], { color: STEEL, glow: 0.8 });
  rings(ctx, cam, barrel(parts, -1, -0.75));
  rings(ctx, cam, barrel(parts, -0.74, CUT));
  for (const [id, radii] of [['ecal', [0.31, 0.385]], ['hcal', [0.4, 0.535]], ['magnet', [0.56, 0.64]], ['muon', [0.7, 0.96]]]) if (!parts[id]) radii.forEach((r) => ghost(ctx, cam, r));
  rings(ctx, cam, barrel(parts, CUT, 0.3), open);
  rings(ctx, cam, barrel(parts, 0.31, 0.65), open);
  const caps = barrel(parts, 0.66, 1);
  const lid = (part, r1, z0, z1, mat) => part && caps.push({ r0: 0.07, r1, z0, z1, ...mat });
  if (parts.timing) lid(1, 0.53, 0.68, 0.86, { color: '#f4f1de', split: 2, glow: 1.2, grid: [5, 1, 6] });
  else if (parts.hcal) lid(1, 0.53, 0.74, 0.92, { color: COL.n, split: 2, glow: 1.15, grid: [4, 1, 3] });
  else lid(parts.ecal, 0.36, 0.68, 0.73, { color: COL.gamma, split: 2 + parts.ecal, grid: [4, 1, 1] });
  rings(ctx, cam, caps, open);
  for (const slab of endcap(parts)) rings(ctx, cam, [{ ...pipe, z0: slab[0].z0, z1: slab[0].z1 }, ...slab], open);
  rings(ctx, cam, [{ ...pipe, z0: 1.4, z1: 1.75 }]);
  if (stage > 2) { // forward calorimeter and the last focusing magnet
    rings(ctx, cam, [{ r0: 0.03, r1: 0.2, z0: 1.75, z1: 1.98, color: COPPER, split: 2, glow: 0.75 }]);
    rings(ctx, cam, [{ r0: 0.03, r1: 0.13, z0: 2, z1: 4, color: COPPER, split: 3, line: 0, glow: 1.2 }]);
    for (const z of [2.2, 2.7, 3.2]) rings(ctx, cam, [{ r0: 0.13, r1: 0.15, z0: z, z1: z + 0.06, color: COPPER, split: 3, line: 0, glow: 1.5 }]);
  } else rings(ctx, cam, [{ ...pipe, z0: 1.75, z1: 4 }]);
  RACKS.slice(0, parts.trigger).forEach(([x, z]) => box(ctx, cam, [x - 0.13, x + 0.13], [FLOOR, FLOOR + 0.5], [z - 0.15, z + 0.15], { color: '#ffb84d', glow: 0.6, grid: [1, 6, 1] }));
  person(ctx, cam, [-1.1, FLOOR, 0.6], stage > 5 ? 0.17 : 0.25);
  if (captions && w > 640) {
    const on = (r, deg) => polar(r, (deg * Math.PI) / 180, CUT);
    callouts(ctx, cam, [
      parts.muon && ['Muon chambers', COL.mu, on(0.88, 135)], parts.magnet && ['Solenoid', COIL, on(0.6, 150)],
      parts.hcal && ['Hadron calorimeter', '#86acff', on(0.47, 165)], parts.ecal && ['EM calorimeter', COL.gamma, on(0.35, 185)],
      parts.timing && ['Timing layer', '#f4f1de', on(0.29, 200)], parts.tracker && ['Silicon tracker', COL.pi, on(0.2, 215)],
      parts.btag && ['Pixels', COL.b, on(0.045, 230)],
    ].filter(Boolean), 14, 78, 21);
  }
  return cam;
}

function colliderEvents(ctx, cam, h, parts, events, now) {
  const bend = parts.magnet ? 1.5 : 0;
  const at = (tr, r) => {
    // Beyond the solenoid the field is returned through the iron, so muons bend back.
    const inside = Math.min(r, 0.58), outside = Math.max(0, r - 0.58);
    return polar(r, tr.phi + (tr.q * bend * (inside - 0.6 * outside)) / tr.pt, r * tr.slope);
  };
  const see = (tr, r) => cam.project(at(tr, r));
  const unitPx = cam.scale;
  // The two beams on their way to meet each other. The far one is hidden until it leaves the closed part of the barrel.
  for (let i = 0; i < 3; i++) {
    const z = 3 * (1 - ((now * 0.8 + i / 3) % 1));
    glow(ctx, cam.project([0, 0, z]), 7, COL.signal, 0.9);
    if (-z > CUT) glow(ctx, cam.project([0, 0, -z]), 7, COL.pi, 0.9);
  }
  RACKS.slice(0, parts.trigger).forEach(([x, z], k) => {
    for (let i = 0; i < 12; i++) {
      const [px, py] = cam.project([x - 0.13, FLOOR + 0.06 + 0.083 * Math.floor(i / 2), z - 0.07 + 0.14 * (i % 2)]);
      ctx.fillStyle = Math.sin(now * (2 + ((i * 7 + k) % 5)) + i * 2.4 + k) > 0 ? COL.gamma : '#24504a';
      ctx.fillRect(px - 1, py - 1, 2.5, 2.5);
    }
  });
  for (const ev of events) {
    const age = now - ev.t;
    const fade = ev.life === Infinity ? 1 : Math.max(0, 1 - age / ev.life);
    const grow = Math.min(1, age / 0.22);
    glow(ctx, cam.project([0, 0, 0]), unitPx * (0.1 + 0.12 * grow), COL.signal, ev.life === Infinity ? 0.7 : fade * fade * 0.8);
    for (const tr of ev.tracks) {
      const color = COL[tr.kind];
      if (tr.kind === 'met') {
        strokePath(ctx, [see(tr, 0), see(tr, 0.62 * grow)], '#ffffff', fade * 0.9, 2, [7, 6]);
        continue;
      }
      const end = REACH[tr.kind] * grow, neutral = tr.kind === 'gamma' || tr.kind === 'n';
      const seen = neutral ? 0.35 : parts.tracker ? 0.95 : 0.4;
      beamTrack(ctx, range(15, (i) => see(tr, (end * i) / 14)), color, fade * seen * (tr.signal ? 1 : 0.7), tr.signal && !neutral, neutral ? [3, 4] : null);
      if (grow < 1) continue;
      // Energy towers stand on the inner face of the calorimeter that stopped the particle.
      const tower = (r, len, col, on) => {
        if (!on) return;
        const pts = [see(tr, r), see(tr, r + len)], width = unitPx * (tr.signal ? 0.04 : 0.028);
        strokePath(ctx, pts, '#070a12', fade * 0.6, width + 2);
        strokePath(ctx, pts, col, fade * (tr.signal ? 1 : 0.8), width);
        if (tr.signal) glow(ctx, pts[0], unitPx * 0.09, col, fade * 0.6);
      };
      const size = Math.min(1, tr.pt / 12);
      if (tr.kind === 'gamma' || tr.kind === 'e') tower(0.31, 0.04 + 0.16 * size, COL.gamma, parts.ecal);
      else if (tr.kind !== 'mu') tower(0.4, 0.04 + 0.16 * size, COL.n, parts.hcal);
      else if (parts.muon) for (const r of parts.muon > 1 ? [0.68, 0.78, 0.88, 0.97] : [0.68, 0.88]) glow(ctx, see(tr, r), unitPx * 0.06, color, fade);
    }
    for (const tr of ev.tracks) if (tr.label) label(ctx, see(tr, 0.74), tr.label, { met: '#ffffff', gamma: COL.tau }[tr.kind] || COL.b);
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
// Everything stands in a row along z, with the target at z = 0.
const BENCH = -0.95, RING = { x: 1.25, z: -1.75, r: 1.25 };
const depthOf = (parts) => (parts.muon ? 4 : parts.hcal ? 2.95 : parts.ecal ? 2.4 : parts.magnet ? 1.95 : parts.tracker ? 1.5 : 1.1);

function targetCamera(w, h, stage, parts) {
  const wide = w / h > 1.5, z0 = !wide ? -1.1 : stage ? -2.3 : -3.6, z1 = depthOf(parts);
  const tall = parts.muon ? 0.9 : parts.hcal || parts.magnet ? 0.75 : 0.55;
  const fit = [z0, z1].flatMap((z) => [[-0.6, BENCH, z], [0.6, BENCH, z], [0.6, z > 0 ? tall : 0.3, z], [-0.6, z > 0 ? tall : 0.3, z]]);
  if (stage && wide) fit.push([RING.x + RING.r, 0.1, RING.z]);
  return makeCamera({ azimuth: wide ? 1.02 : 0.72, elevation: 0.3, distance: 15, target: [0, 0, (z0 + z1) / 2], fit, box: wide ? [w * 0.08, stage ? 32 : 52, w * 0.9, h - (stage ? 42 : 62)] : [8, 64, w - 16, h - 72] });
}

function targetScene(ctx, w, h, stage, parts, captions) {
  const cam = targetCamera(w, h, stage, parts);
  floor(ctx, cam, BENCH, [-2, 3.2], [-4.4, 5.2], 0.4);
  const slab = (size, z0, z1, mat) => box(ctx, cam, [-size, size], [-size, size], [z0, z1], mat);
  const stand = (z, top) => box(ctx, cam, [-0.12, 0.12], [BENCH, top], [z - 0.05, z + 0.05], { color: COIL, glow: 0.55, line: 0.35 });
  const pipe = (z0, z1) => rings(ctx, cam, [{ r0: 0.01, r1: 0.032, z0, z1, color: SILVER, line: 0, split: 1 }]);
  if (stage) { // the synchrotron: a ring of bending magnets that lets the beam out along z
    strokePath(ctx, range(61, (i) => cam.project(ringPoint(i / 60))), SILVER, 0.7, 3);
    const magnets = range(14, (i) => (i + 0.5) / 14).filter((u) => Math.abs(u - 0.5) > 0.06);
    const far = (u) => Math.hypot(...ringPoint(u).map((x, i) => x - cam.pos[i]));
    for (const u of magnets.sort((a, b) => far(b) - far(a))) {
      const a = u * TAU, half = 0.15;
      solid(ctx, cam, range(8, (i) => {
        const r = RING.r + (i & 1 ? 0.1 : -0.1), b = a + (i & 4 ? half : -half);
        return [RING.x + r * Math.cos(b), i & 2 ? 0.11 : -0.11, RING.z + r * Math.sin(b)];
      }), { color: COIL, glow: 1.1, line: 0.8, grid: [1, 2, 3] });
    }
    pipe(-1.75, -0.05);
  } else { // the linac: a copper tank, cut open, with drift tubes that get longer as the protons get faster
    for (const z of [-3.9, -3.1, -2.3, -1.5, -0.7]) stand(z, -0.26);
    let z = -4;
    for (let i = 0; z < -0.6; i++) {
      const len = 0.1 + i * 0.012;
      const shell = { r0: 0.25, r1: 0.29, z0: z, z1: z + len + 0.07, color: COPPER, line: 0, split: 2, glow: 0.95 };
      rings(ctx, cam, [shell], open);
      rings(ctx, cam, [{ r0: 0.03, r1: 0.085, z0: z, z1: z + len, color: SILVER, line: 0, split: 2, glow: 1.3 }]);
      z += len + 0.07;
    }
    pipe(z, -0.05);
  }
  stand(0, -0.1);
  slab(0.09, -0.04, 0.04, { color: SILVER, glow: 1.4 });
  const pad = parts.tracker || parts.ecal ? [0.13, 0.2] : [0.3, 0.55];
  stand(pad[1], -pad[0]);
  slab(pad[0], pad[1], pad[1] + 0.05, { color: COL.signal, glow: 1.4, line: 1 });
  if (parts.tracker) range(1 + 2 * parts.tracker, (i) => slab(0.36, 0.45 + (0.6 * i) / (2 * parts.tracker), 0.46 + (0.6 * i) / (2 * parts.tracker), { color: COL.pi, alpha: 0.5, glow: 0.8, line: 0.95, grid: [4, 8, 1] }));
  if (parts.magnet) { // dipole, open towards the camera
    stand(1.5, -0.72);
    const z = [1.25, 1.8], steel = { color: STEEL, glow: 1.15 };
    box(ctx, cam, [0.42, 0.62], [-0.72, 0.72], z, steel);
    box(ctx, cam, [-0.5, 0.42], [-0.72, -0.5], z, steel);
    box(ctx, cam, [-0.42, 0.36], [-0.5, -0.42], [1.21, 1.84], { color: COPPER, glow: 1.2, grid: [1, 1, 5] });
    box(ctx, cam, [-0.42, 0.36], [0.42, 0.5], [1.21, 1.84], { color: COPPER, glow: 1.2, grid: [1, 1, 5] });
    box(ctx, cam, [-0.5, 0.42], [0.5, 0.72], z, steel);
  }
  if (parts.ecal) { stand(2.1, -0.5); slab(0.5, 2, 2.22, { color: COL.gamma, line: 0.8, grid: [6 + 2 * parts.ecal, 6 + 2 * parts.ecal, 1] }); }
  if (parts.hcal) { stand(2.6, -0.62); slab(0.62, 2.42, 2.82, { color: COL.n, glow: 1.15, line: 0.8, grid: [5, 5, 7] }); }
  if (parts.muon) for (const z of [3.05, 3.4, 3.75]) {
    slab(0.72, z, z + 0.14, { color: STEEL, glow: 1.15 });
    slab(0.76, z + 0.18, z + 0.22, { color: SILVER, grid: [3, 6, 1] });
  }
  person(ctx, cam, [-1.05, BENCH, 0.55], 0.62);
  if (captions && w > 640) {
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const say = (on, text, color, size, z) => { if (!on) return; const [x, y] = cam.project([size, size, z]); ctx.lineWidth = 4; ctx.strokeStyle = '#0c111e'; ctx.strokeText(text, x, y - 9); ctx.fillStyle = color; ctx.fillText(text, x, y - 9); };
    say(!parts.tracker && !parts.ecal, 'Scintillator', COL.signal, pad[0], pad[1]);
    say(parts.tracker, 'Tracker', COL.pi, 0.36, 0.5); say(parts.magnet, 'Magnet', COIL, 0.72, 1.52);
    say(parts.ecal, 'ECAL', COL.gamma, 0.5, 2.1); say(parts.hcal, 'HCAL', '#86acff', 0.62, 2.62); say(parts.muon, 'Muon chambers', COL.mu, 0.76, 3.5);
  }
  return cam;
}

const ringPoint = (u) => [RING.x + RING.r * Math.cos(u * TAU), 0, RING.z + RING.r * Math.sin(u * TAU)];

function targetEvents(ctx, cam, h, stage, parts, events, now) {
  const n = 5 + stage * 5;
  for (let i = n - 1; i >= 0; i--) {
    const u = (now * (0.5 + stage * 0.15) + i / n) % 1;
    // In the synchrotron: once around, then out through the gap at u = 0.5 where the ring touches the beam line.
    const p = !stage ? [0, 0, -4 + 4 * u] : u < 0.75 ? ringPoint(0.5 - (u / 0.75)) : [0, 0, RING.z * (1 - (u - 0.75) / 0.25)];
    const at = cam.project(p);
    glow(ctx, at, i ? 5 : 10, i ? COL.pi : COL.signal, i ? 0.7 : 1);
    if (!i && at[0] > 16) { ctx.font = '12px system-ui, sans-serif'; ctx.fillStyle = COL.signal; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('you', at[0], at[1] - 12); }
  }
  const stop = { gamma: 2.05, e: 2.05, pi: 2.55, n: 2.55, mu: 4.1, b: 2.55, tau: 2.55, met: 4.1 }, reach = depthOf(parts);
  for (const ev of events) {
    const age = now - ev.t, fade = Math.max(0, 1 - age / ev.life), grow = Math.min(1, age / 0.25);
    glow(ctx, cam.project([0, 0, 0]), 8 + 14 * fade, COL.signal, fade);
    for (const tr of ev.tracks) {
      const open = 0.05 + 0.13 * Math.abs(tr.slope), kick = parts.magnet ? (tr.q * 0.3) / Math.max(1.5, tr.pt) : 0;
      const at = (z) => [open * Math.cos(tr.phi) * z, open * Math.sin(tr.phi) * z + kick * Math.max(0, z - 1.5), z];
      const last = Math.min(stop[tr.kind], reach), end = last * grow, neutral = !tr.q;
      beamTrack(ctx, [0, Math.min(end, 1.5), end].map((z) => cam.project(at(z))), COL[tr.kind] || '#ffffff', fade * (neutral ? 0.45 : parts.tracker ? 0.9 : 0.45), tr.signal && !neutral, neutral ? [3, 4] : null);
      if (grow < 1) continue;
      if (!parts.tracker && !parts.ecal && open * 0.55 < 0.3) glow(ctx, cam.project(at(0.55)), 16 * fade + 3, COL.signal, fade);
      if (parts.tracker && tr.q) for (const z of [0.45, 0.75, 1.05]) glow(ctx, cam.project(at(z)), 4, COL.pi, fade * 0.9);
      const [x, y] = cam.project(at(last));
      if ((stop[tr.kind] === 2.05 && parts.ecal) || (stop[tr.kind] === 2.55 && parts.hcal)) glow(ctx, [x, y], tr.signal ? 24 : 15, COL[tr.kind], fade);
      if (tr.kind === 'mu' && parts.muon) for (const z of [3.25, 3.6, 3.95]) glow(ctx, cam.project(at(z)), 8, COL.mu, fade);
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

// The solids only change when something is bought or the panel is resized, so they are drawn once and kept.
const FADE = 0.7;
const stills = new WeakMap();
function still(canvas, w, h, stageIndex, parts, collider, captions, now) {
  const key = JSON.stringify([canvas.width, canvas.height, stageIndex, parts, captions]);
  const old = stills.get(canvas);
  if (old?.key === key) return old;
  const image = document.createElement('canvas');
  image.width = canvas.width; image.height = canvas.height;
  const ctx = image.getContext('2d');
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.lineJoin = 'round';
  const cam = (collider ? colliderScene : targetScene)(ctx, w, h, stageIndex, parts, captions);
  const resized = old && (old.image.width !== image.width || old.image.height !== image.height);
  const next = { key, image, cam, since: now, before: resized ? null : old?.image };
  stills.set(canvas, next);
  return next;
}

export function drawDetector(canvas, stageIndex, parts, events, now) {
  const { ctx, w, h } = fitCanvas(canvas);
  if (w < 20 || h < 20) return;
  const collider = stageIndex >= STAGES.findIndex((s) => s.id === 'sps');
  const captions = !events.some((e) => e.life === Infinity);
  const scene = still(canvas, w, h, stageIndex, parts, collider, captions, now);
  const mix = scene.before ? Math.min(1, (now - scene.since) / FADE) : 1;
  if (mix < 1) { ctx.globalAlpha = 1 - mix; ctx.drawImage(scene.before, 0, 0, w, h); } else scene.before = null;
  ctx.globalAlpha = mix; ctx.drawImage(scene.image, 0, 0, w, h); ctx.globalAlpha = 1;
  if (collider) colliderEvents(ctx, scene.cam, h, parts, events, now);
  else targetEvents(ctx, scene.cam, h, stageIndex, parts, events, now);
}
