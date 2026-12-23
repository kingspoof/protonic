// A very small 3D engine: perspective camera and shaded, outlined solids on a 2D canvas.
// World axes: x sideways, y up, z along the beam. There is no depth buffer, so callers draw back to front.
const PANEL = [12, 17, 30];
const LIGHT = [-0.42, 0.8, 0.43];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const n = Math.hypot(...a) || 1; return a.map((x) => x / n); };
const lerp = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

// Mix a colour into the panel background: 0 is invisible, 1 is the full colour.
function tint(hex, t) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${lerp(PANEL, c, t).map(Math.round)})`;
}

// `azimuth` is measured from the beam axis, `elevation` from the floor. The points in `fit` fill `box` = [x, y, w, h].
export function makeCamera({ azimuth, elevation, distance, target, fit, box }) {
  const dir = [-Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)];
  const pos = target.map((t, i) => t + dir[i] * distance);
  const right = unit(cross([0, 1, 0], dir)), up = cross(dir, right);
  const flat = (p) => {
    const d = sub(p, pos), depth = -dot(d, dir);
    return [(dot(d, right) * distance) / depth, (-dot(d, up) * distance) / depth];
  };
  const seen = fit.map(flat);
  const xs = seen.map((p) => p[0]), ys = seen.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const scale = Math.min(box[2] / (x1 - x0), box[3] / (y1 - y0));
  const ox = box[0] + box[2] / 2 - (scale * (x0 + x1)) / 2, oy = box[1] + box[3] / 2 - (scale * (y0 + y1)) / 2;
  return { pos, scale, project: (p) => { const [x, y] = flat(p); return [ox + scale * x, oy + scale * y]; } };
}

// Corner i of a solid sits at (i & 1, i & 2, i & 4) along its three axes.
const FACES = [[0, 2, 6, 4, 1, 2], [1, 3, 7, 5, 1, 2], [0, 1, 5, 4, 0, 2], [2, 3, 7, 6, 0, 2], [0, 1, 3, 2, 0, 1], [4, 5, 7, 6, 0, 1]];

function path(ctx, pts) {
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

// mat: color, glow (overall brightness), line (outline strength), alpha, grid (cells along each axis).
export function solid(ctx, cam, corners, mat) {
  const { color, glow = 1, line = 0.8, alpha = 1, grid } = mat;
  const centre = corners.reduce((a, p) => a.map((x, i) => x + p[i] / 8), [0, 0, 0]);
  for (const [a, b, c, d, u, v] of FACES) {
    const quad = [corners[a], corners[b], corners[c], corners[d]];
    let n = unit(cross(sub(quad[2], quad[0]), sub(quad[3], quad[1])));
    if (dot(n, sub(quad[0], centre)) < 0) n = n.map((x) => -x);
    if (dot(n, sub(cam.pos, quad[0])) <= 0) continue;
    const fill = tint(color, Math.min(0.92, (0.2 + 0.42 * Math.max(0, dot(n, LIGHT))) * glow));
    ctx.beginPath(); path(ctx, quad.map(cam.project)); ctx.closePath();
    ctx.globalAlpha = alpha; ctx.fillStyle = fill; ctx.fill();
    ctx.globalAlpha = line ? 1 : alpha; ctx.lineWidth = line ? 0.8 : 0.6;
    ctx.strokeStyle = line ? tint(color, line) : fill; ctx.stroke();
    if (!grid) continue;
    ctx.beginPath();
    // Face corners run a → b along the first free axis for x-faces, and along the lower axis otherwise.
    const [n1, n2] = [grid[u], grid[v]];
    for (let i = 1; i < n1; i++) path(ctx, [lerp(quad[0], quad[1], i / n1), lerp(quad[3], quad[2], i / n1)].map(cam.project));
    for (let i = 1; i < n2; i++) path(ctx, [lerp(quad[0], quad[3], i / n2), lerp(quad[1], quad[2], i / n2)].map(cam.project));
    ctx.globalAlpha = 0.55; ctx.lineWidth = 0.6; ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function box(ctx, cam, [x0, x1], [y0, y1], [z0, z1], mat) {
  solid(ctx, cam, Array.from({ length: 8 }, (_, i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]), mat);
}

export const polar = (r, phi, z, [x, y] = [0, 0]) => [x + r * Math.cos(phi), y + r * Math.sin(phi), z];

// Concentric pieces in one slab of z, in exact back-to-front order. Pieces must not overlap in radius.
// Wedges farther from the camera's side go first; within a wedge, whatever is behind the camera's foot point goes first.
export const WEDGES = 12;
export function rings(ctx, cam, pieces, keep = () => true, axis = [0, 0]) {
  const cx = cam.pos[0] - axis[0], cy = cam.pos[1] - axis[1], side = Math.atan2(cy, cx), step = (2 * Math.PI) / WEDGES;
  const away = (phi) => Math.abs(Math.atan2(Math.sin(phi - side), Math.cos(phi - side)));
  const farFirst = (n, from, width) => Array.from({ length: n }, (_, i) => from + (i + 0.5) * width).sort((a, b) => away(b) - away(a));
  for (const mid of farFirst(WEDGES, 0, step)) {
    if (!keep(Math.floor(mid / step))) continue;
    const reach = cx * Math.cos(mid) + cy * Math.sin(mid);
    const gap = (p) => Math.abs((p.r0 + p.r1) / 2 - reach);
    for (const p of [...pieces].sort((a, b) => gap(b) - gap(a))) {
      const n = p.split || 1, width = step / n, pad = p.pad || 0;
      for (const phi of farFirst(n, mid - step / 2, width)) {
        solid(ctx, cam, Array.from({ length: 8 }, (_, i) =>
          polar(i & 1 ? p.r1 : p.r0, phi + (i & 2 ? 1 : -1) * (width / 2 - pad), i & 4 ? p.z1 : p.z0, axis)), p);
      }
    }
  }
}
