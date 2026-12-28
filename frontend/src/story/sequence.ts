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
// Viewport offsets are shared with the natural-flow copy layout.
export const offsets = [0, 1.27, 2.07, 2.86, 3.16, 3.76, 4.59];
export function progressAt(scroll: number) {
  // Give the wordmark time to drift back before the first full turn.
  if (scroll < offsets[1]) return clamp((scroll - 0.28) / (offsets[1] - 0.28));
  const index = offsets.findIndex((v) => v > scroll);
  if (index < 0) return last;
  if (index === 0) return 0;
  const a = offsets[index - 1];
  return index - 1 + (scroll - a) / (offsets[index] - a);
}
export function poses(progress: number, w: number, h: number, quiet: boolean) {
  const narrow = (w < 770 && w / h <= 1.32) || w / h <= 1.02;
  const size = narrow
    ? Math.min(w * 0.91, h * 0.47)
    : Math.min(w * 0.49, h * 0.81);
  const center = (step: number) =>
    narrow || step === last
      ? w * 0.5
      : w * (step === 2 || step === 5 ? 0.277 : 0.72);
  const cy = h * (narrow ? 0.694 : 0.48);
  const index = Math.min(last - 1, Math.floor(progress));
  const fraction = ease((progress - index - 0.08) / 0.84);
  const arc = quiet ? 0 : Math.sin(fraction * Math.PI);
  const position = (step: number, actor: number): Pose => {
    if (step === 0 && actor === 0) {
      if (narrow)
        return [w * 0.535, h * 0.277, Math.min(w * 0.487, h * 0.276), -0.12];
      return [
        w * 0.741,
        h * 0.219 - ease((w / h - 1.19) / 0.58) * h * 0.032,
        Math.min(w * 0.258, h * 0.291),
        -0.14,
      ];
    }
    const [x, y, s, r] = scenes[step][actor];
    if (step === last && !narrow && actor < 4) {
      const [u, v] = [
        [0.185, 0.286],
        [0.122, 0.68],
        [0.85, 0.316],
        [0.818, 0.739],
      ][actor];
      return [u * w, v * h, size * (actor === 0 ? 0.365 : 0.289), r];
    }
    return [
      center(step) + (x - 0.5) * size,
      cy + (y - 0.5) * size,
      s * size,
      r,
    ];
  };
  const cx = mix(center(index), center(index + 1), fraction);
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
          : Math.max(-0.57, Math.min(0.57, ((cx - x) / size) * 0.85))) + spin;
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
      (i === 0 && index === 0 ? 0.11 : i === 4 ? 0.16 : 0.055);
    return {
      gazeX: 0,
      gazeY: 0,
      blink: 0,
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

// Keep gaze additive so the agent can follow the pointer on either side of a turn.
export function animateCast(
  cast: Cast,
  t: number,
  seconds: number,
  x: number,
  y: number,
  attention: number,
  pop: number,
  selected: number,
) {
  cast.forEach((p, i) => {
    if (!p.width) return;
    const phase = seconds * 1.92 + i * 2.4;
    const follow = attention * (i === 4 ? 0.28 : 0.81);
    p.gazeX = x * attention;
    p.gazeY = Math.min(1, y + (i === 0 ? 0.36 * (1 - ease(t)) : 0)) * attention;
    p.blink = 1 - ease(Math.abs(((seconds + i * 0.61) % 4.05) - 3.91) * 11);
    const hero = i === 0 ? 1 - ease(t) : 0;
    p.yaw += follow * (x * 0.84 + hero * 0.57) + Math.sin(phase * 0.72) * 0.071;
    p.tilt += follow * (p.gazeY * 0.5 - 0.12);
    p.roll += Math.sin(phase * 0.88) * 0.048 - x * follow * 0.102;
    p.y += Math.sin(phase) * p.width * 0.037;
    if (i === selected && pop > 0) {
      p.y -= pop * p.width * 0.113;
      p.roll += pop * 0.24;
      if (i !== 4) p.mood = "glad";
    }
  });
}

// A reversible wave across the eight physical letters of the wordmark.
export function letterTurn(distance: number, index: number) {
  const turn = ease((distance - 0.09 - index * 0.028) / 0.49);
  return {
    lift: turn * 0.78,
    pitch: turn * 1.26,
    twist: Math.sin(turn * Math.PI) * 0.078,
  };
}

// Bound banking even on a large trackpad flick, then settle at rest.
export function bank(previous: number, delta: number, dt: number) {
  if (dt <= 0) return previous;
  const target = Math.tanh(delta / (dt * 2.2));
  return previous + (target - previous) * (1 - Math.exp(-dt * 9));
}
