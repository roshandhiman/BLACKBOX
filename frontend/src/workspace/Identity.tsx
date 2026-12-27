import { memo, useEffect, useRef } from "react";
import type { Agent } from "./types";

const colors = [
  "#ff7940",
  "#56d9ba",
  "#9d8cff",
  "#ffbf55",
  "#71b9ff",
  "#ee86ab",
];
export function identity(agent: Agent) {
  const slot = ["ATLAS", "SCOUT", "VECTOR", "ORION"].indexOf(
    agent.name.toUpperCase(),
  );
  const shape = slot < 0 ? 4 + (parseInt(agent.id.slice(-4), 16) % 2) : slot;
  return { shape, tone: colors[shape] };
}

// Project parametric wire sculptures onto transparent thumbnails once per shape.
// Overlapping contours add light without an animation loop on the dashboard.
const cache = new Map<number, HTMLCanvasElement>();
function renderShape(shape: number, tone: string) {
  const plate = document.createElement("canvas");
  plate.width = plate.height = 640;
  const ctx = plate.getContext("2d")!;
  ctx.translate(320, 320);
  ctx.rotate([-0.62, 0.45, -0.55, 0.4, -0.9, 0.5][shape]);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = tone;
  for (let ring = 0; ring < 98; ring++) {
    const t = (ring / 98) * Math.PI * 2;
    ctx.beginPath();
    for (let sample = 0; sample <= 180; sample++) {
      const p = (sample / 180) * Math.PI * 2;
      let x, y, z;
      if (shape === 0) {
        const r = 159 + 85 * Math.cos(p);
        x = r * Math.cos(t);
        y = r * Math.sin(t);
        z = 104 * Math.sin(p) + 46 * Math.cos(3 * t);
      } else if (shape === 1) {
        const r = 203 + 27 * Math.sin(5 * t + 3 * p);
        x = r * Math.cos(p) * Math.cos(t);
        y = r * Math.cos(p) * Math.sin(t);
        z = r * Math.sin(p);
      } else if (shape === 2) {
        const twist = t + Math.cos(p) * 1.22;
        const r = 122 + 56 * Math.sin(p) + 28 * Math.cos(3 * t);
        x = r * Math.cos(twist);
        y = r * Math.sin(twist);
        z = 201 * Math.cos(p);
      } else if (shape === 3) {
        const r = 158 + 65 * Math.cos(p) + 40 * Math.cos(5 * t);
        x = r * Math.cos(t);
        y = r * Math.sin(t);
        z = 72 * Math.sin(p) + 79 * Math.sin(2 * t);
      } else {
        const r = 154 + 65 * Math.cos(p);
        x = r * Math.cos(t);
        y = r * Math.sin(t);
        z = 85 * Math.sin(p) + 88 * Math.sin(shape * t);
      }
      const angle = [0.86, 0.44, 1.33, 0.6, 0.48, 0.85][shape];
      const v = y * Math.cos(angle) - z * Math.sin(angle);
      if (sample === 0) ctx.moveTo(x, v);
      else ctx.lineTo(x, v);
    }
    ctx.globalAlpha = shape === 1 ? 0.24 : 0.42 + 0.2 * Math.sin(t);
    ctx.stroke();
  }
  return plate;
}

export const Portrait = memo(function Portrait({
  shape,
  tone,
}: {
  shape: number;
  tone: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!cache.has(shape)) cache.set(shape, renderShape(shape, tone));
    canvas.current!.getContext("2d")!.drawImage(cache.get(shape)!, 0, 0);
  }, [shape, tone]);
  return (
    <canvas
      width="640"
      height="640"
      ref={canvas}
      aria-hidden="true"
      className="portrait"
    />
  );
});

export function AgentIcon({ agent }: { agent: Agent }) {
  const style = identity(agent);
  return (
    <span className="avatar glyph">
      <Portrait {...style} />
    </span>
  );
}
