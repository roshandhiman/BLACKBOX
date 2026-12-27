import { useId } from "react";

// A wireframe height field, rendered as scalable contours rather than telemetry.
function height(x: number, z: number) {
  const hill = (c: number, d: number, w: number, h: number) =>
    Math.exp(-(((x - c) / w) ** 2 + ((z - d) / h) ** 2));
  return (
    232 +
    z * 94 -
    157 * hill(528 - 92 * z, 0.3, 92, 0.57) -
    115 * hill(310 + 64 * z, 0.7, 96, 0.45) -
    104 * hill(770 - 50 * z, 0.4, 112, 0.85) -
    20 * Math.sin(x * 0.024 + z * 4) * Math.sin(z * 4 + 0.3) -
    27 * Math.cos(x * 0.014 - z * 5)
  );
}
export function Terrain() {
  const id = useId();
  return (
    <svg
      className="terrain"
      viewBox="0 0 800 320"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#ff622a" stopOpacity="0" />
          <stop offset=".31" stopColor="#ff5d20" stopOpacity=".6" />
          <stop offset=".65" stopColor="#ff783f" />
          <stop offset="1" stopColor="#f65013" stopOpacity=".55" />
        </linearGradient>
      </defs>
      {Array.from({ length: 67 }, (_, i) => {
        const z = i / 66;
        const line = Array.from(
          { length: 161 },
          (_, j) => j * 5 + "," + height(j * 5, z).toFixed(2),
        ).join(" ");
        return (
          <path
            key={i}
            d={"M" + line + " L800 400 L0 400 Z"}
            fill="#111112"
            stroke={"url(#" + id + ")"}
            strokeWidth={i % 5 === 0 ? 1.3 : 0.8}
            strokeOpacity={0.85 - 0.45 * z}
          />
        );
      })}
    </svg>
  );
}
