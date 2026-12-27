import { ease, type Cast } from "./sequence";

// Small, curved trails pass the work from one screen to the next.
export function signals(
  canvas: HTMLCanvasElement,
  cast: Cast,
  t: number,
  seconds: number,
) {
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, canvas.width, canvas.height);
  const alpha = ease((t - 0.73) * 3) * (1 - ease((t - 5.08) * 3.4));
  if (!alpha) return;
  const pairs =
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
  for (const [a, b] of pairs) {
    const from = cast[a],
      to = cast[b];
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const cx = (to.x + from.x) * 0.5 - dy * 0.23,
      cy = (from.y + to.y) * 0.5 + dx * 0.23;
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.quadraticCurveTo(cx, cy, to.x, to.y);
    c.globalAlpha = alpha * 0.62;
    c.lineWidth = 2;
    c.strokeStyle = "#fff";
    c.stroke();
    const f = (seconds * 0.515 + a * 0.34 + 0.38) % 1;
    const at = (s: number, m: number, e: number) =>
      s * (1 - f) ** 2 + 2 * m * f * (1 - f) + e * f * f;
    c.fillStyle = "#fff";
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(at(from.x, cx, to.x), at(from.y, cy, to.y), 4.5, 0, Math.PI * 2);
    c.fill();
  }
}
