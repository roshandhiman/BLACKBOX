import { ease, type Cast } from "./sequence";

export function signals(canvas: HTMLCanvasElement, group: Cast, t: number) {
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, canvas.width, canvas.height);
  if (t < 0.5) return;
  const orange = "#ff7133",
    red = "#ff3939",
    green = "#70eac2";
  function wire(
    from: number,
    to: number,
    start: number,
    end: number,
    tone = orange,
  ) {
    if (t < start || t > end) return;
    const a = group[from],
      b = group[to],
      progress = (t - start) / (end - start);
    const travel = ease(progress);
    c.save();
    c.globalAlpha = ease(progress * 5) * ease((1 - progress) * 5);
    c.strokeStyle = tone;
    c.setLineDash([4, 7]);
    c.lineWidth = 1.5;
    c.lineDashOffset = -t * 48;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
    const x = Math.round(a.x + (b.x - a.x) * travel),
      y = Math.round(a.y + (b.y - a.y) * travel);
    c.fillStyle = tone;
    c.fillRect(x - 7, y - 7, 14, 14);
    c.fillStyle = "#151518";
    c.fillRect(x - 4, y - 4, 8, 8);
    c.restore();
  }
  wire(0, 1, 0.65, 1.6);
  wire(0, 2, 0.72, 1.49);
  wire(0, 1, 1.25, 2.28);
  wire(1, 2, 1.55, 2.5, green);
  wire(2, 0, 1.88, 2.59);
  wire(4, 0, 2.57, 3.54, red);
  wire(2, 4, 3.03, 3.55, red);
  wire(0, 3, 3.43, 4.8, green);
  wire(1, 3, 3.54, 4.66, green);
  wire(2, 3, 3.69, 4.6, green);
  wire(0, 3, 4.44, 5.54, green);
  wire(3, 2, 4.44, 5.54, green);
  wire(2, 1, 4.44, 5.54, green);
  wire(1, 0, 4.44, 5.54, green);
  if (t > 2.58 && t < 3.58) {
    const { x, y, width } = group[4];
    const gap = width * 0.655;
    c.fillStyle = red;
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        const left = x + dx * gap,
          top = y + dy * gap;
        c.fillRect(left, top, -dx * 16, dy * 3);
        c.fillRect(left, top, dx * 3, -dy * 16);
      }
  }
  if (t > 4.5 && t < 5.6) {
    const x = (group[0].x + group[2].x) / 2,
      y = (group[0].y + group[2].y) / 2;
    const u = Math.max(3, Math.round(group[0].width * 0.047));
    c.save();
    c.globalAlpha = ease((t - 4.5) * 3) * ease((5.6 - t) * 3);
    c.fillStyle = green;
    for (let j = -4; j <= 4; j++)
      c.fillRect(x + u * j, y + (3 - Math.abs(j + 1)) * u, u * 1.6, u * 1.9);
    c.restore();
  }
  if (t > 5.36) {
    const p = ease((t - 5.36) / 0.7);
    const x = (group[0].x + group[3].x) / 2,
      y = (group[0].y + group[3].y) / 2;
    const spread = group[0].width * 2.05;
    for (let i = 0; i < 72; i++) {
      const r = spread * (0.42 + 0.6 * Math.abs(Math.cos(i * 132))) * p;
      c.fillStyle = [orange, "#ffc657", "#b199ff", green][i % 4];
      c.fillRect(
        x + r * Math.cos(i * 2.4),
        y + r * Math.sin(i * 2.4) - spread * p * (1 - p),
        3 + (i % 4),
        3 + ((i + 1) % 5),
      );
    }
  }
}
