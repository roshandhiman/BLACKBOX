import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const colors = ["#8935ff", "#06d4bb", "#ff3988", "#ffac09", "#fb262e"];
export type Mood = "awake" | "glad" | "alert" | "angry";
const ink = "#151521";
export function television(index: number) {
  const body = new Group();
  const shell = colors[index];
  const villain = index === 4;
  const screen = villain ? "#23070c" : "#0b0d17";
  const ivory = villain ? "#ff2636" : "#f6fcff";
  const shellMaterial = new MeshStandardMaterial({
    color: shell,
    roughness: 0.18,
    metalness: 0.32,
  });
  function material(color: string, glow = false) {
    if (color === shell && !glow) return shellMaterial;
    return new MeshStandardMaterial({
      color,
      roughness: 0.47,
      emissive: glow ? new Color(color) : new Color(0),
      emissiveIntensity: glow ? 0.9 : 0,
    });
  }
  function part(
    geometry: BoxGeometry | CylinderGeometry | SphereGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    glow = false,
    parent = body,
  ) {
    const mesh = new Mesh(geometry, material(color, glow));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    color: string,
    glow = false,
    parent = body,
  ) {
    return part(
      r ? new RoundedBoxGeometry(w, h, d, 3, r) : new BoxGeometry(w, h, d),
      color,
      x,
      y,
      z,
      glow,
      parent,
    );
  }
  function ball(
    x: number,
    y: number,
    z: number,
    r: number,
    color: string,
    glow = false,
  ) {
    return part(new SphereGeometry(r, 18, 12), color, x, y, z, glow);
  }
  function rod(a: Vector3, b: Vector3, r: number, color: string) {
    const v = b.clone().sub(a);
    const mid = a.clone().addScaledVector(v, 0.5);
    const m = part(
      new CylinderGeometry(r, r, v.length(), 12),
      color,
      mid.x,
      mid.y,
      mid.z,
    );
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), v.normalize());
  }

  // Back cover, seam, resin shell and inset black glass.
  box(0, 0, -0.225, 1.91, 1.46, 0.86, 0.24, shell);
  box(0, 0, -0.132, 1.979, 1.498, 0.08, 0.035, ink);
  box(0, 0, 0.16, 2, 1.54, 0.63, 0.21, shell);
  box(
    0,
    0.015,
    0.347,
    1.77,
    1.267,
    0.36,
    0.15,
    villain ? "#4f1419" : "#383059",
  );
  box(0, 0.018, 0.399, 1.655, 1.156, 0.34, 0.135, "#20212b");
  box(0, 0.018, 0.448, 1.575, 1.084, 0.3, 0.105, screen);
  // Vents, tiny side knobs, floating feet and the rear battery panel.
  box(0, 0, -0.64, 1.32, 0.88, 0.06, 0.03, ink);
  for (let i = 0; i < 6; i++)
    box(-0.48 + i * 0.19, 0, -0.68, 0.085, 0.48, 0.035, 0.015, "#3b3941");
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 4; i++)
      box(sign * 0.954, 0.24 - i * 0.118, -0.35, 0.038, 0.052, 0.31, 0.02, ink);
    box(sign * 1.006, -0.026, 0.105, 0.13, 0.43, 0.32, 0.065, ink);
    box(sign * 1.064, -0.026, 0.105, 0.12, 0.314, 0.245, 0.055, shell);
    const boot = box(sign * 0.56, -0.827, 0.02, 0.355, 0.24, 0.55, 0.09, ink);
    boot.rotation.z = sign * 0.14;
    box(sign * 0.56, -0.915, 0.04, 0.32, 0.078, 0.49, 0.037, shell).rotation.z =
      sign * 0.14;
  }
  for (let i = 0; i < 3; i++)
    box(-0.59 + i * 0.091, -0.664, 0.469, 0.055, 0.022, 0.022, 0.009, ink);
  ball(0.609, -0.657, 0.472, 0.032, "#ffe2aa", true);
  if (villain) {
    for (const sign of [-1, 1])
      part(
        new CylinderGeometry(0.014, 0.17, 0.47, 6),
        ink,
        sign * 0.705,
        0.91,
        0,
      ).rotation.z = -sign * 0.42;
  } else {
    box(0, 0.758, -0.075, 0.39, 0.116, 0.27, 0.05, ink);
    const tip = new Vector3(0.22, 0.8 + 0.4, -0.09);
    rod(new Vector3(0, 0.78, -0.075), tip, 0.034, "#8e8d94");
    ball(tip.x, tip.y, tip.z, 0.125, shell);
    ball(tip.x, tip.y + 0.008, tip.z + 0.076, 0.064, "#ffdda7", true);
  }
  const eyes: Mesh[] = [];
  const faces = {} as Record<Mood, Group>;
  for (const mood of ["awake", "alert", "glad", "angry"] as const) {
    const face = new Group();
    faces[mood] = face;
    body.add(face);
    for (const sign of [-1, 1]) {
      if (mood === "glad") {
        for (let i = -2; i <= 2; i++)
          box(
            sign * 0.35 + i * 0.065,
            0.18 - Math.abs(i) * 0.06,
            0.605,
            0.073,
            0.098,
            0.014,
            0,
            ivory,
            true,
            face,
          );
      } else {
        const eye = box(
          sign * 0.355,
          0.073,
          0.53,
          mood === "alert" ? 0.21 : 0.171,
          mood === "angry" ? 0.157 : 0.353,
          0.18,
          0.056,
          ivory,
          true,
          face,
        );
        eyes.push(eye);
        if (mood === "angry") eye.rotation.z = sign * 0.47;
      }
      if (mood === "awake" || mood === "glad") {
        for (let j = 0; j < 2; j++)
          box(
            sign * (0.434 + j * 0.078),
            -0.176,
            0.604,
            0.046,
            0.075,
            0.01,
            0,
            "#ff826c",
            true,
            face,
          ).rotation.z = -0.26;
      }
    }
    if (mood === "alert")
      box(0, -0.19, 0.61, 0.089, 0.125, 0.02, 0.01, ivory, true, face);
    else {
      const d = mood === "angry" ? -1 : 1;
      box(0, -0.183, 0.61, 0.147, 0.043, 0.01, 0, ivory, true, face);
      for (const sign of [-1, 1])
        box(
          sign * 0.091,
          -0.183 + 0.036 * d,
          0.61,
          0.044,
          0.071,
          0.01,
          0,
          ivory,
          true,
          face,
        );
    }
  }
  return {
    body,
    emotion: (mood: Mood, gazeX: number, gazeY: number, blink: number) => {
      faces[mood].position.set(gazeX * 0.139, -gazeY * 0.117, 0);
      for (const eye of eyes) eye.scale.y = 1 - blink * 0.93;
      for (const [key, group] of Object.entries(faces))
        group.visible = key === mood;
    },
  };
}
