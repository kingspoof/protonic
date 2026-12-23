// The burst of tracks behind a new particle. Colour comes from the canvas's CSS `color`.
import { fitCanvas } from './detector.js';

const DELAY = 0.75, GROW = 0.7, LENGTH = 2.6; // seconds; the delay matches the symbol landing in style.css

export function playBurst(canvas, calm) {
  const color = getComputedStyle(canvas).color;
  const tracks = Array.from({ length: 46 }, () => ({
    phi: Math.random() * 2 * Math.PI, bend: (Math.random() - 0.5) * 2.4, len: 0.45 + Math.random() * 0.75, white: Math.random() < 0.25,
  }));
  const start = performance.now();

  function draw(t) {
    const { ctx, w, h } = fitCanvas(canvas);
    const grow = Math.max(0, Math.min(1, (t - DELAY) / GROW)), reach = (1 - (1 - grow) ** 3) * w * 0.5;
    const settle = Math.max(0.28, 1 - Math.max(0, t - DELAY) / 2); // fade to a quiet backdrop, not to nothing
    ctx.lineWidth = 1.4;
    for (const tr of tracks) {
      ctx.strokeStyle = tr.white ? '#fff' : color;
      ctx.globalAlpha = settle * 0.8;
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const f = (i / 12) * tr.len, a = tr.phi + tr.bend * f * grow;
        ctx.lineTo(w / 2 + Math.cos(a) * reach * f, h / 2 + Math.sin(a) * reach * f);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = Math.max(0, 0.75 - Math.abs(t - DELAY) * 3); // the flash
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  if (calm) return draw(LENGTH);
  (function step() {
    const t = (performance.now() - start) / 1000;
    if (!canvas.isConnected) return;
    draw(Math.min(t, LENGTH));
    if (t < LENGTH) requestAnimationFrame(step);
  })();
}
