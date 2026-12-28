import { ease, letterTurn } from "./sequence";
import {
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

function finish(color: string, metalness = 0.32) {
  return new MeshStandardMaterial({ color, metalness, roughness: 0.2 });
}

// A condensed alphabet with rounded counters, drawn in local type units.
function counter(x: number, y: number, w: number, h: number) {
  const hole = new Path();
  const r = Math.min(0.115, w / 2, h / 2);
  hole.moveTo(x + r, y);
  hole.lineTo(x + w - r, y);
  hole.quadraticCurveTo(x + w, y, x + w, y + r);
  hole.lineTo(x + w, y + h - r);
  hole.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  hole.lineTo(x + r, y + h);
  hole.quadraticCurveTo(x, y + h, x, y + h - r);
  hole.lineTo(x, y + r);
  hole.quadraticCurveTo(x, y, x + r, y);
  return hole;
}
function glyph(letter: string) {
  const s = new Shape();
  s.moveTo(0, 0);
  switch (letter) {
    case "B":
      s.lineTo(0, 1.5);
      s.lineTo(0.53, 1.5);
      s.quadraticCurveTo(0.96, 1.5, 0.96, 1.13);
      s.quadraticCurveTo(0.96, 0.85, 0.76, 0.79);
      s.quadraticCurveTo(1, 0.73, 1, 0.43);
      s.quadraticCurveTo(1, 0, 0.58, 0);
      s.holes.push(
        counter(0.33, 0.88, 0.29, 0.355),
        counter(0.33, 0.265, 0.32, 0.38),
      );
      break;
    case "L":
      s.lineTo(0, 1.5);
      s.lineTo(0.36, 1.5);
      s.lineTo(0.36, 0.31);
      s.lineTo(0.82, 0.31);
      s.lineTo(0.82, 0);
      break;
    case "A": {
      s.lineTo(0.3, 1.5);
      s.lineTo(0.8, 1.5);
      s.lineTo(1.1, 0);
      s.lineTo(0.742, 0);
      s.lineTo(0.696, 0.298);
      s.lineTo(0.398, 0.298);
      s.lineTo(0.35, 0);
      const hole = new Path();
      hole.moveTo(0.435, 0.56);
      hole.lineTo(0.66, 0.56);
      hole.lineTo(0.565, 1.205);
      hole.lineTo(0.53, 1.205);
      hole.closePath();
      s.holes.push(hole);
      break;
    }
    case "O":
    case "C":
      s.moveTo(0, 0.48);
      s.lineTo(0, 1.02);
      s.bezierCurveTo(0, 1.37, 0.16, 1.52, 0.503, 1.52);
      s.bezierCurveTo(0.84, 1.52, 1.006, 1.37, 1.006, 1.02);
      if (letter === "C") {
        s.lineTo(1.006, 0.89);
        s.lineTo(0.65, 0.89);
        s.lineTo(0.65, 1.07);
        s.bezierCurveTo(0.65, 1.286, 0.356, 1.286, 0.356, 1.07);
        s.lineTo(0.356, 0.43);
        s.bezierCurveTo(0.356, 0.214, 0.65, 0.214, 0.65, 0.43);
        s.lineTo(0.65, 0.62);
        s.lineTo(1.006, 0.62);
      } else s.holes.push(counter(0.352, 0.274, 0.302, 0.952));
      s.lineTo(1.006, 0.48);
      s.bezierCurveTo(1.006, 0.13, 0.84, -0.02, 0.503, -0.02);
      s.bezierCurveTo(0.16, -0.02, 0, 0.13, 0, 0.48);
      break;
    case "K":
      s.lineTo(0, 1.5);
      s.lineTo(0.35, 1.5);
      s.lineTo(0.35, 0.87);
      s.lineTo(0.65, 1.5);
      s.lineTo(1.025, 1.5);
      s.lineTo(0.654, 0.81);
      s.lineTo(1.048, 0);
      s.lineTo(0.65, 0);
      s.lineTo(0.417, 0.529);
      s.lineTo(0.35, 0.403);
      s.lineTo(0.35, 0);
      break;
    case "X":
      s.lineTo(0.332, 0.77);
      s.lineTo(0.019, 1.5);
      s.lineTo(0.41, 1.5);
      s.lineTo(0.57, 1.017);
      s.lineTo(0.745, 1.5);
      s.lineTo(1.115, 1.5);
      s.lineTo(0.79, 0.77);
      s.lineTo(1.132, 0);
      s.lineTo(0.74, 0);
      s.lineTo(0.562, 0.51);
      s.lineTo(0.37, 0);
      break;
  }
  s.closePath();
  return s;
}

function sculpt(
  shape: Shape,
  depth: number,
  radius: number,
  material: MeshStandardMaterial,
) {
  const geom = new ExtrudeGeometry(shape, {
    depth,
    bevelSegments: 6,
    bevelSize: radius,
    bevelThickness: radius,
    curveSegments: 12,
  });
  return new Mesh(geom, material);
}

function lettering() {
  const type = new Group();
  const pearl = finish("#fffaff", 0.25),
    edge = finish("#6232d6", 0.46);
  let advance = 0;
  for (const char of "BLACKBOX") {
    const s = glyph(char);
    const face = sculpt(s, 0.06, 0.031, pearl);
    const side = sculpt(s, 0.18, 0.038, edge);
    side.position.set(advance, -0.78, -0.21);
    face.position.set(advance, -0.75, 0);
    const letter = new Group();
    letter.position.x = advance + 0.5;
    side.position.x = face.position.x = -0.5;
    letter.add(side, face);
    type.add(letter);
    side.geometry.computeBoundingBox();
    advance += side.geometry.boundingBox!.max.x + 0.095;
  }
  const width = advance - 0.09;
  for (const mesh of type.children) mesh.position.x -= width / 2;
  return { type, width };
}

function heart() {
  const s = new Shape();
  s.moveTo(0, -0.42);
  s.bezierCurveTo(-0.07, -0.35, -0.45, -0.08, -0.45, 0.17);
  s.bezierCurveTo(-0.45, 0.43, -0.155, 0.49, 0, 0.261);
  s.bezierCurveTo(0.155, 0.49, 0.45, 0.43, 0.45, 0.17);
  s.bezierCurveTo(0.45, -0.08, 0.07, -0.35, 0, -0.42);
  s.closePath();
  return sculpt(s, 0.04, 0.085, finish("#ff1985", 0.42));
}
function sparkle() {
  const s = new Shape();
  s.moveTo(0, 0.59);
  s.quadraticCurveTo(0.06, 0.065, 0.45, 0);
  s.quadraticCurveTo(0.06, -0.065, 0, -0.59);
  s.quadraticCurveTo(-0.06, -0.065, -0.45, 0);
  s.quadraticCurveTo(-0.06, 0.065, 0, 0.59);
  return sculpt(s, 0.04, 0.045, finish("#ffb609", 0.44));
}
function message() {
  const root = new Group(),
    surface = finish("#9635ff");
  root.add(new Mesh(new RoundedBoxGeometry(1, 0.68, 0.33, 6, 0.16), surface));
  const tail = new Shape();
  tail.moveTo(-0.28, -0.29);
  tail.lineTo(-0.23, -0.46);
  tail.lineTo(-0.035, -0.29);
  tail.closePath();
  const tip = sculpt(tail, 0.125, 0.04, surface);
  tip.position.z = -0.08;
  root.add(tip);
  for (const x of [-0.222, 0, 0.222]) {
    const dot = new Mesh(
      new SphereGeometry(0.074, 20, 12),
      finish("#fffaff", 0.07),
    );
    dot.position.set(x, 0, 0.167);
    root.add(dot);
  }
  return root;
}

export type View = {
  x: number;
  y: number;
  seconds: number;
  scroll: number;
  progress: number;
  distance: number;
  speed: number;
  still: boolean;
};
export function sculptures() {
  const { type, width } = lettering();
  const group = new Group();
  const ring = new Mesh(
    new TorusGeometry(0.36, 0.112, 28, 64),
    finish("#b5ff0b", 0.33),
  );
  const objects = [heart(), sparkle(), message(), ring, sparkle()];
  group.add(type, ...objects);
  function render(
    w: number,
    h: number,
    { x, y, seconds: t, scroll, progress, distance, speed, still }: View,
  ) {
    const compact = w / h <= 1.02 || (w < 770 && w / h <= 1.32);
    const unit = Math.min(w, 1.48 * h);
    const scale = Math.min(w * 0.894, h * 1.85) / width;
    type.position.set(
      w * 0.5 + x * unit * 0.008,
      h * (compact ? 0.49 : 0.54) + scroll - y * unit * 0.007,
      -380,
    );
    type.scale.set(
      scale,
      Math.min(scale * (compact ? 1.22 : 1.04), h * 0.168),
      scale,
    );
    type.rotation.set(
      -0.175 + y * 0.067,
      0.028 + x * 0.104,
      Math.min(0.063, (0.083 * h) / w) + x * 0.013,
      "ZXY",
    );
    type.visible = scroll < h * 0.77;
    if (type.visible)
      type.children.forEach((letter, i) => {
        const { lift, pitch, twist } = letterTurn(still ? 0 : distance, i);
        letter.position.y = lift;
        letter.rotation.set(pitch, twist * 1.5, twist);
      });
    const returnTrip = ease((progress - 5.24) / 0.72);
    const finale = compact
      ? [
          [0.12, 0.55],
          [0.87, 0.52],
          [0.91, 0.87],
          [0.32, 0.94],
          [0.1, 0.9],
        ]
      : [
          [0.08, 0.115],
          [0.31, 0.22],
          [0.925, 0.555],
          [0.688, 0.865],
          [0.27, 0.8],
        ];
    // Each object drifts at its own depth through the opening view.
    const layout = compact
      ? [
          [0.158, 0.29, 0.16, 0.29],
          [0.801, 0.2, 0.103, -0.19],
          [0.146, 0.796, 0.144, -0.29],
          [0.881, 0.739, 0.152, 0.65],
          [0.26, 0.135, 0.054, 0.18],
        ]
      : [
          [0.185, 0.196, 0.121, 0.27],
          [0.439, 0.188, 0.067, -0.2],
          [0.146, 0.713, 0.134, -0.28],
          [0.854, 0.695, 0.158, 0.66],
          [0.935, 0.545, 0.05, 0.23],
        ];
    objects.forEach((o, i) => {
      const [u, v, d, a] = layout[i],
        phase = t * (1.05 + i * 0.079) + i * 2.1;
      const depth = i % 2 === 0 ? 1.28 : 1.025;
      o.visible = scroll < h * 1.23 || returnTrip > 0;
      if (!o.visible) return;
      if (returnTrip > 0) {
        const [fx, fy] = finale[i];
        o.position.set(
          fx * w - x * unit * 0.018,
          h * (1 - fy) -
            h * (1 - returnTrip) * 0.55 +
            unit * (y * 0.014 + Math.sin(phase) * 0.012),
          -180,
        );
        o.scale.setScalar(unit * d * 0.64 * returnTrip);
        o.rotation.set(
          0.28 + y * 0.15,
          (1 - returnTrip) * 4 + 0.38 * Math.sin(phase),
          a + 0.18 * Math.cos(phase),
        );
        return;
      }
      o.position.set(
        w * u - x * unit * 0.025 * depth,
        h * (1 - v) +
          scroll * depth +
          unit * (y * 0.02 + Math.sin(phase) * 0.012),
        -170,
      );
      o.rotation.set(
        (i === 3 ? 1.04 : 0.15) + 0.17 * y + 0.1 * Math.cos(phase),
        (i === 0 ? -0.44 : 0.37) + 0.4 * x + 0.19 * Math.sin(phase),
        a +
          0.13 * Math.sin(phase) +
          speed * 0.34 +
          (still ? 0 : (i % 2 ? 1 : -1) * distance * 1.7),
        "ZXY",
      );
      o.scale.setScalar(d * unit);
    });
  }
  return { group, render };
}
