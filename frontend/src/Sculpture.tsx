import { useEffect, useRef } from "react";

// A trefoil tube sampled in a moving orthonormal frame. No network data.
function curve(t: number) {
  return [
    Math.sin(t) + 2 * Math.sin(2 * t),
    Math.cos(t) - 2 * Math.cos(2 * t),
    -1.25 * Math.sin(3 * t),
  ];
}
function mesh() {
  const points: number[] = [];
  for (let i = 0; i < 620; i++) {
    const t = (i * Math.PI) / 310;
    const p = curve(t);
    const d = curve(t + 0.001).map((v, j) => v - p[j]);
    const length = Math.hypot(...d);
    const [a, b, c] = d.map((v) => v / length);
    const h = Math.hypot(a, b);
    for (let j = 0; j < 88; j++) {
      const phi = (j * Math.PI) / 44 + t * 3;
      const u = Math.cos(phi),
        v = Math.sin(phi);
      const x = (-b * u - a * c * v) / h,
        y = (a * u - b * c * v) / h,
        z = h * v;
      const r = 0.69 + 0.045 * Math.sin(t * 12 + phi * 3);
      points.push(
        p[0] + x * r,
        p[1] + y * r,
        p[2] + z * r,
        0.48 + 0.5 * z,
        j % 11 === 0 ? 1 : 0,
      );
    }
  }
  return new Float32Array(points);
}

export default function Sculpture({ playing }: { playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const phase = useRef(0);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const points = mesh();
    const colors = Array.from(
      { length: 64 },
      (_, i) =>
        "rgb(" +
        Math.min(255, 70 + i * 6) +
        "," +
        (13 + i * 2.3) +
        "," +
        (2 + i * 0.95) +
        ")",
    );
    let frame = 0,
      last = 0,
      hover = 0,
      target = 0;
    function draw(time: number) {
      if (playing) frame = requestAnimationFrame(draw);
      if (playing && time - last < 40) return;
      if (last && playing) phase.current += Math.min(time - last, 80) * 0.00024;
      last = time;
      hover += (target - hover) * 0.06;
      const angle = phase.current;
      const tilt = 0.48 + 0.17 * Math.sin(angle) + hover;
      const ca = Math.cos(tilt),
        sa = Math.sin(tilt);
      const cb = Math.cos(0.48 + angle * 0.4),
        sb = Math.sin(0.48 + angle * 0.4);
      const w = canvas.width,
        h = canvas.height,
        s = Math.min(w / 8.1, h / 8.55);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.8;
      for (let i = 0; i < points.length; i += 5) {
        const x = points[i],
          y = points[i + 1] * ca - points[i + 2] * sa,
          z = points[i + 1] * sa + points[i + 2] * ca;
        const depth = (z + 3.5) / 7;
        const radius = s * (0.011 + 0.012 * depth + 0.006 * points[i + 4]);
        ctx.fillStyle =
          colors[
            Math.min(
              63,
              Math.max(
                0,
                Math.floor(32 * points[i + 3] + 27 * depth + 8 * points[i + 4]),
              ),
            )
          ];
        ctx.fillRect(
          w * 0.5 + s * (x * cb - y * sb),
          h * 0.5 + s * (x * sb + y * cb),
          radius,
          radius,
        );
      }
    }
    const observer = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 2);
      canvas.width = canvas.clientWidth * scale;
      canvas.height = canvas.clientHeight * scale;
      if (!playing) draw(0);
    });
    observer.observe(canvas);
    canvas.onpointermove = (e) => {
      target = (e.offsetX / canvas.clientWidth - 0.5) * 0.65;
    };
    canvas.onpointerleave = () => {
      target = 0;
    };
    if (playing) frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.onpointermove = canvas.onpointerleave = null;
    };
  }, [playing]);
  return <canvas ref={ref} aria-hidden="true" />;
}
