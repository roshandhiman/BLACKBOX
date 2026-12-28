import { ease, type Cast } from "./sequence";

type Pen = CanvasRenderingContext2D;
const ink = "#21164c",
  palette = ["#d7ff49", "#ff83bf", "#fffdf4", "#7132ef", "#5bedd2"];
const tau = 2 * Math.PI;

// Folded notes turn with the tangent of each curved flight path.
function handoff(
  c: Pen,
  a: Cast[number],
  b: Cast[number],
  phase: number,
  alpha: number,
) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  if (Math.hypot(dx, dy) < (a.width + b.width) * 0.54) return;
  const cx = (a.x + b.x) / 2 - dy * 0.24,
    cy = (a.y + b.y) / 2 + dx * 0.24;
  c.save();
  c.globalAlpha = alpha * 0.66;
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.quadraticCurveTo(cx, cy, b.x, b.y);
  c.setLineDash([4, 7]);
  c.lineDashOffset = -phase * 44;
  c.strokeStyle = ink;
  c.lineWidth = 1.7;
  c.stroke();
  c.setLineDash([]);
  const at = (s: number, m: number, e: number) =>
    s * (1 - phase) ** 2 + 2 * m * phase * (1 - phase) + e * phase ** 2;
  c.translate(at(a.x, cx, b.x), at(a.y, cy, b.y));
  c.rotate(
    Math.atan2(
      (cy - a.y) * (1 - phase) + (b.y - cy) * phase,
      (cx - a.x) * (1 - phase) + (b.x - cx) * phase,
    ),
  );
  const unit = Math.min(1.45, Math.min(a.width, b.width) / 115);
  c.scale(unit, unit);
  c.globalAlpha = alpha;
  c.lineJoin = "round";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(18, 0);
  c.lineTo(-12, -12);
  c.lineTo(-6, 0);
  c.lineTo(-12, 12);
  c.closePath();
  c.fillStyle = "#fffdf4";
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(18, 0);
  c.lineTo(-6, 0);
  c.lineTo(-12, 12);
  c.closePath();
  c.fillStyle = "#b8a4ff";
  c.fill();
  c.stroke();
  c.restore();
}

function scan(c: Pen, p: Cast[number], alpha: number, seconds: number) {
  if (alpha <= 0 || p.width < 1) return;
  c.save();
  c.translate(p.x, p.y);
  c.globalAlpha = alpha;
  const r = p.width * 0.62;
  c.lineWidth = Math.max(2, r * 0.027);
  c.lineCap = "round";
  c.strokeStyle = "#a10b49";
  for (let i = 0; i < 4; i++) {
    c.rotate(tau / 4);
    c.beginPath();
    c.moveTo(r * 0.69, r);
    c.lineTo(r, r);
    c.lineTo(r, r * 0.69);
    c.stroke();
  }
  c.strokeStyle = "#fff7dc";
  const y = r * 0.85 * Math.sin(seconds * 3.4);
  c.beginPath();
  c.moveTo(-r, y);
  c.lineTo(r, y);
  c.stroke();
  c.restore();
}

function burst(c: Pen, x: number, y: number, r: number, f: number) {
  if (f <= 0 || f >= 1) return;
  c.save();
  c.translate(x, y);
  c.globalAlpha = 1 - ease(f);
  c.strokeStyle = "#fff";
  c.lineWidth = 2;
  c.beginPath();
  c.arc(0, 0, r * (0.43 + 0.52 * f), 0, tau);
  c.stroke();
  for (let i = 0; i < 14; i++) {
    c.rotate(tau / 14);
    c.fillStyle = palette[i % 5];
    c.fillRect(
      r * (0.46 + (1 - (1 - f) ** 3) * (0.36 + (i % 3) * 0.12)),
      -2,
      r * 0.1,
      4,
    );
  }
  c.restore();
}

// Repeatable trajectories when scrubbing in either direction.
function confetti(c: Pen, w: number, h: number, t: number, seconds: number) {
  const f = ease((t - 5.32) / 0.68);
  if (!f) return;
  c.save();
  c.globalAlpha = f;
  for (let i = 0; i < 56; i++) {
    const seed = (i * 0.618034) % 1,
      side = i % 2 ? 1 : -1;
    const u = (seed + seconds * (0.037 + 0.007 * (i % 4))) % 1;
    const x =
      w * (0.5 + side * (0.5 - f * (0.03 + 0.28 * (((i * 37) % 53) / 53)))) +
      Math.sin(i + u * 10) * 14;
    const y = h * (u * 1.22 - 0.1 + (1 - f) * 0.75);
    c.save();
    c.translate(x, y);
    c.rotate(i + u * 9);
    const size = Math.min(w, h) * 0.013;
    c.fillStyle = palette[i % 5];
    c.fillRect(
      -size * 0.5,
      -size * 0.25,
      size,
      size * 0.54 * Math.cos(i + u * 16),
    );
    c.restore();
  }
  c.restore();
}

export function signals(
  canvas: HTMLCanvasElement,
  cast: Cast,
  t: number,
  seconds: number,
  selected: number,
  age: number,
  still: boolean,
  w: number,
  h: number,
) {
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, w, h);
  const alpha = ease((t - 0.69) * 3) * (1 - ease((t - 5.08) * 3.4));
  if (alpha) {
    const paths =
      t < 3.83
        ? [
            [0, 1],
            [1, 2],
          ]
        : [
            [1, 2],
            [2, 3],
            [3, 0],
          ];
    for (const [a, b] of paths) {
      const phase = still ? 0.5 : (seconds * 0.36 + a * 0.33 + t * 0.6) % 1;
      handoff(c, cast[a], cast[b], phase, alpha);
    }
    scan(c, cast[4], ease((t - 2.69) * 4) * (1 - ease((t - 3.3) * 4)), seconds);
  }
  if (still) return;
  const p = cast[selected];
  if (p && age < 0.72) burst(c, p.x, p.y, p.width, age / 0.72);
  const reviewer = cast[3];
  if (t > 3.5 && t < 4.36)
    burst(c, reviewer.x, reviewer.y, reviewer.width, (t - 3.5) / 0.86);
  confetti(c, w, h, t, seconds);
}
