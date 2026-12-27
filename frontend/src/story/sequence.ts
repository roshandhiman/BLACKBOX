import type { Mood } from "./Television";
export const names = ["ATLAS", "SCOUT", "VECTOR", "ORION", "INTRUDER"];
export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export function ease(v: number) {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
// Local stage units: horizontal position, vertical position, width, roll.
type Pose = [number, number, number, number];
const off: Pose = [1.2, 0.6, 0, 0];
const scenes: Pose[][] = [
  [[0.7, 0.75, 0.35, 0.12], off, off, off, off],
  [
    [0.48, 0.27, 0.32, 0.13],
    [0.16, 0.7, 0.26, -0.12],
    [0.81, 0.7, 0.26, 0.12],
    off,
    off,
  ],
  [
    [0.14, 0.28, 0.25, -0.13],
    [0.47, 0.63, 0.25, 0.08],
    [0.84, 0.32, 0.25, 0.16],
    off,
    off,
  ],
  [
    [0.12, 0.23, 0.21, 0.21],
    [0.11, 0.66, 0.19, -0.16],
    [0.43, 0.82, 0.19, 0.09],
    off,
    [0.73, 0.4, 0.39, -0.15],
  ],
  [
    [0.21, 0.19, 0.22, -0.12],
    [0.18, 0.71, 0.19, -0.11],
    [0.58, 0.8, 0.2, 0.07],
    [0.55, 0.39, 0.29, 0.12],
    [1.85, -0.25, 0, -2.6],
  ],
  [
    [0.18, 0.22, 0.23, -0.18],
    [0.17, 0.7, 0.23, -0.13],
    [0.78, 0.7, 0.23, 0.1],
    [0.76, 0.22, 0.23, 0.2],
    off,
  ],
  [
    [0.34, 0.31, 0.27, -0.16],
    [0.13, 0.72, 0.23, 0.21],
    [0.72, 0.27, 0.26, 0.14],
    [0.61, 0.76, 0.22, -0.16],
    off,
  ],
];
export const last = scenes.length - 1;
export function poses(progress: number, w: number, h: number, quiet: boolean) {
  const narrow = (w < 770 && w / h <= 1.32) || w / h <= 1.02;
  const size = narrow
    ? Math.min(w * 0.89, h * 0.49)
    : Math.min(w * 0.45, h * 0.76);
  const cx = narrow ? w * 0.5 : w * 0.708,
    cy = h * (narrow ? 0.675 : 0.48);
  const index = Math.min(last - 1, Math.floor(progress));
  const fraction = ease((progress - index - 0.08) / 0.84);
  const arc = quiet ? 0 : Math.sin(fraction * Math.PI);
  const position = (step: number, actor: number): Pose => {
    if (step === 0 && actor === 0) {
      if (narrow)
        return [w * 0.692, h * 0.674, Math.min(w * 0.345, h * 0.219), 0.13];
      return [w * 0.815, h * 0.684, Math.min(w * 0.183, h * 0.284), 0.14];
    }
    const [x, y, s, r] = scenes[step][actor];
    return [cx + (x - 0.5) * size, cy + (y - 0.5) * size, s * size, r];
  };
  return names.map((_, i) => {
    const from = position(index, i),
      to = position(index + 1, i);
    // Hold the impersonator while its credentials are checked, then eject it.
    const phase =
      index === 3 && i === 4 ? ease((progress - 3.31) / 0.55) : fraction;
    const [x, y, width, roll] = from.map((v, k) => mix(v, to[k], phase));
    const rejected = index === 3 && i === 4 && !quiet;
    const recoil = rejected ? Math.sin(phase * Math.PI) * size * 0.16 : 0;
    const spin = !quiet && index === 0 && i === 0 ? fraction * 4 * Math.PI : 0;
    const yaw =
      (i === 0 && index === 0
        ? mix(-0.49, 0.017, fraction)
        : i === 4
          ? -0.46
          : ((cx - x) / size) * 0.85) + spin;
    const mood: Mood =
      i === 4
        ? "angry"
        : progress > 5.32
          ? "glad"
          : progress > 2.5 && progress < 3.75
            ? "alert"
            : "awake";
    const bounce =
      (quiet ? 0 : Math.sin(phase * Math.PI)) *
      size *
      (i === 0 && index === 0 ? 0.31 : i === 4 ? 0.16 : 0.055);
    return {
      x: x + recoil,
      y: y - bounce,
      width,
      roll:
        roll -
        (rejected ? phase * Math.PI * 2 : 0) +
        arc * (i % 2 ? 0.08 : -0.12),
      yaw,
      mood,
      tilt: 0.129 + arc * 0.31,
    };
  });
}
export type Cast = ReturnType<typeof poses>;
