import { useEffect, useRef } from "react";
import {
  Scene,
  Group,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  WebGLRenderer,
  DirectionalLight,
  HemisphereLight,
  SphereGeometry,
  CylinderGeometry,
  TorusGeometry,
  PMREMGenerator,
  type BufferGeometry,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const ink = "#171336",
  milk = "#fff8ee",
  steel = "#c8d7ff";
function mesh(
  g: Group,
  geometry: BufferGeometry,
  color: string,
  x: number,
  y: number,
  z: number,
  metal = 0.12,
) {
  const obj = new Mesh(
    geometry,
    new MeshStandardMaterial({ color, roughness: 0.24, metalness: metal }),
  );
  g.add(obj);
  obj.position.set(x, y, z);
  return obj;
}
function ball(
  g: Group,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h = w,
  d = w,
) {
  const o = mesh(g, new SphereGeometry(1, 32, 20), color, x, y, z);
  o.scale.set(w, h, d);
  return o;
}
function block(
  g: Group,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r: number,
) {
  return mesh(g, new RoundedBoxGeometry(w, h, d, 4, r), color, x, y, z);
}
function arc(
  g: Group,
  color: string,
  x: number,
  y: number,
  z: number,
  r: number,
  tube: number,
  angle = Math.PI * 2,
) {
  return mesh(
    g,
    new TorusGeometry(r, tube, 20, 64, angle),
    color,
    x,
    y,
    z,
    0.42,
  );
}

function lock() {
  const root = new Group(),
    shackle = new Group();
  root.add(shackle);
  arc(shackle, steel, 0, 0.69, 0, 0.53, 0.126, Math.PI);
  for (const s of [-1, 1])
    mesh(
      shackle,
      new CylinderGeometry(0.126, 0.126, 0.75, 24),
      steel,
      s * 0.53,
      0.32,
      0,
      0.75,
    );
  block(root, "#6730db", 0, -0.39, 0, 1.99, 1.55, 0.8, 0.29);
  block(root, "#9561ff", 0, -0.36, 0.19, 1.95, 1.5, 0.52, 0.24);
  ball(root, ink, 0, -0.25, 0.455, 0.245, 0.245, 0.043);
  mesh(root, new CylinderGeometry(0.09, 0.17, 0.42, 32), ink, 0, -0.51, 0.459);
  for (const s of [-1, 1]) {
    const wing = new Group();
    root.add(wing);
    wing.position.set(0.83 * s, -0.18, 0);
    wing.rotation.z = 0.42 * s;
    for (let i = 0; i < 3; i++)
      ball(
        wing,
        milk,
        s * (0.36 - i * 0.058),
        -0.205 * i,
        0,
        0.46 - i * 0.045,
        0.15,
        0.15,
      );
  }
  const ring = arc(root, "#ffe123", -1.14, 0.89, 0.32, 0.21, 0.082);
  const fob = new Group();
  root.add(fob);
  fob.position.set(1.06, -0.79, 0.78);
  fob.rotation.z = -0.72;
  arc(fob, "#e3ff2c", 0, 0.35, 0, 0.239, 0.092);
  block(fob, "#d6ff29", 0, -0.18, 0, 0.17, 0.65, 0.16, 0.05);
  for (const y of [-0.42, -0.245])
    block(fob, "#d6ff29", 0.11, y, 0, 0.21, 0.108, 0.16, 0.035);
  return {
    root,
    animate(t: number, x: number, y: number, p: number) {
      root.rotation.set(
        0.1 + y * 0.32,
        -0.28 + x * 0.58,
        0.1 + 0.05 * Math.sin(t),
      );
      root.position.y = 0.045 * Math.sin(2 * t);
      shackle.position.y = 0.32 * p;
      shackle.rotation.y = 0.36 * p;
      ring.rotation.y = t * 1.3;
      fob.rotation.z = -0.72 + 0.18 * Math.sin(t * 1.8) + p * 0.9;
    },
  };
}

function character(index: number) {
  const root = new Group(),
    head = new Group(),
    face = new Group();
  const color = ["#8a45ff", "#ff8b30", "#1edac1", "#ff4881"][index % 4];
  root.add(head);
  head.add(face);
  ball(root, color, 0, -0.48, -0.06, 0.64, 0.68, 0.49);
  ball(head, color, 0, 0.21, 0, 0.91, 0.82, 0.79);
  ball(head, milk, 0, 0.19, 0.32, 0.817, 0.705, 0.61);
  const eyes: Mesh[] = [],
    hands: Mesh[] = [];
  for (const s of [-1, 1]) {
    const eye = ball(face, ink, s * 0.258, 0.225, 0.904, 0.076, 0.138, 0.057);
    eyes.push(eye);
    ball(face, "#ff899c", s * 0.43, 0.045, 0.831, 0.112, 0.052, 0.039);
    const pad = ball(head, ink, 0.876 * s, 0.16, 0, 0.168, 0.294, 0.28);
    pad.rotation.z = s * 0.1;
    ball(head, color, 0.995 * s, 0.16, 0, 0.097, 0.215, 0.206);
    hands.push(ball(root, milk, s * 0.52, -0.645, 0.75, 0.192, 0.17, 0.195));
    ball(root, ink, s * 0.38, -1.05, 0.345, 0.26, 0.2, 0.35);
    if (index % 4 === 1)
      ball(head, color, s * 0.54, 0.85, 0, 0.247, 0.263, 0.21);
    if (index % 4 === 2)
      mesh(
        head,
        new CylinderGeometry(0.036, 0.24, 0.49, 24),
        color,
        s * 0.52,
        0.896,
        0,
      ).rotation.z = -s * 0.4;
  }
  arc(face, ink, 0, 0.083, 0.933, 0.113, 0.022, Math.PI).rotation.z = Math.PI;
  arc(head, ink, 0, 0.19, -0.064, 0.884, 0.055, Math.PI);
  if (index % 4 === 0) {
    for (const s of [-1, 1])
      ball(head, "#b0ee32", s * 0.144, 1.21, 0, 0.126, 0.241, 0.09).rotation.z =
        -s * 0.77;
  }
  if (index % 4 === 3) {
    ball(head, ink, 0, 1.03, 0, 0.52, 0.18, 0.47);
    mesh(head, new CylinderGeometry(0.27, 0.39, 0.29, 32), ink, 0, 1.19, 0);
  }
  block(root, "#4c4179", 0, -0.97, 0.76, 1.95, 0.127, 1.06, 0.06);
  const laptop = block(root, steel, 0, -0.62, 1.14, 1.04, 0.67, 0.074, 0.05);
  laptop.rotation.x = 0.15;
  ball(root, color, 0, -0.62, 1.19, 0.089, 0.089, 0.018);
  return {
    root,
    animate(t: number, x: number, y: number, p: number) {
      const phase = t * 2 + index * 1.8;
      head.rotation.set(
        0.095 + y * 0.23 + p * 0.12,
        x * 0.52,
        0.05 * Math.sin(phase),
      );
      head.position.y = 0.035 * Math.sin(phase) + p * 0.04;
      face.position.x = x * 0.055;
      face.position.y = -y * 0.038;
      for (const eye of eyes)
        eye.scale.y =
          0.138 *
          Math.max(
            0.09,
            Math.min(1, Math.abs(((t + index * 0.7) % 4) - 2) * 14),
          );
      hands.forEach(
        (hand, i) =>
          (hand.position.y =
            -0.675 + p * (0.08 + 0.095 * Math.sin(t * 13 + i * 3.14))),
      );
    },
  };
}

export function Characters({
  kind = "desk",
  count = 1,
  working = -1,
  room = false,
}: {
  kind?: "desk" | "lock";
  count?: number;
  working?: number;
  room?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    current = useRef(working);
  current.current = working;
  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
    if (!gl) {
      canvas.classList.add("unavailable");
      return;
    }
    const renderer = new WebGLRenderer({
      canvas,
      context: gl,
      alpha: true,
      antialias: true,
    });
    const scene = new Scene(),
      camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 80);
    camera.position.z = 20;
    const env = new RoomEnvironment(),
      pmrem = new PMREMGenerator(renderer),
      map = pmrem.fromScene(env, 0.04);
    env.dispose();
    pmrem.dispose();
    scene.environment = map.texture;
    scene.environmentIntensity = 0.69;
    const key = new DirectionalLight(0xfff8ed, 1.96),
      rim = new DirectionalLight(0xc8eaff, 2.5);
    key.position.set(-4, 6, 5);
    rim.position.set(3, 3, -4);
    scene.add(key, rim, new HemisphereLight(0xfefaff, 0xb8c1ff, 0.82));
    const cast = Array.from({ length: count }, (_, i) =>
      kind === "lock" ? lock() : character(i),
    );
    cast.forEach(({ root }) => scene.add(root));
    const ro = new ResizeObserver(() => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(1.8, devicePixelRatio));
      renderer.setSize(w, h, false);
      const width = Math.max(
        kind === "lock" ? 3.9 : 2.58 * count,
        (3.35 * w) / h,
      );
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.top = (width * h) / w / 2;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      cast.forEach(
        ({ root }, i) => (root.position.x = width * ((i + 0.5) / count - 0.5)),
      );
      renderer.render(scene, camera);
    });
    ro.observe(canvas);
    const quiet = matchMedia("(prefers-reduced-motion:reduce)");
    let x = 0,
      y = 0,
      dx = 0,
      dy = 0,
      tap = -2,
      raf = 0,
      last = -100,
      visible = true;
    const observer = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
    });
    observer.observe(canvas);
    function move(e: PointerEvent) {
      dx = (e.clientX / innerWidth) * 2 - 1;
      dy = (e.clientY / innerHeight) * 2 - 1;
    }
    function click() {
      tap = performance.now() / 1000;
    }
    function frame(ms: number) {
      raf = requestAnimationFrame(frame);
      if (!visible || ms - last < 31) return;
      last = ms;
      const t = quiet.matches ? 0 : ms * 0.001;
      x += (dx - x) * 0.25;
      y += (dy - y) * 0.25;
      cast.forEach(({ root, animate }, i) => {
        const pop = quiet.matches
          ? 0
          : Math.sin(Math.PI * Math.min(1, t - tap));
        const focus = current.current;
        const typing = focus === i;
        const listen = focus >= 0 && !typing;
        const glance = listen
          ? Math.sign(focus - i) * 0.78
          : Math.sin(t * 0.95 + i * 2.1) * 0.16;
        const beat = Math.sin(t * 4 + i) * 0.09;
        animate(
          t,
          quiet.matches ? 0 : room ? glance : x,
          quiet.matches
            ? 0
            : room
              ? typing
                ? 0.95 + beat
                : listen
                  ? 0.18 + beat
                  : 0.59
              : y,
          quiet.matches
            ? 0
            : room
              ? Number(typing)
              : Math.max(pop, Number(typing)),
        );

        if (kind === "desk") {
          root.rotation.y =
            (count / 2 - i - 0.5) * 0.15 + (room && listen ? glance * 0.16 : 0);
          root.rotation.x = 0.1;
          root.position.y = room ? (typing ? 0.065 : 0) : pop * 0.18;
        }
      });
      renderer.render(scene, camera);
    }
    if (!room) {
      window.addEventListener("pointermove", move);
      canvas.addEventListener("click", click);
    }
    frame(0);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      observer.disconnect();
      window.removeEventListener("pointermove", move);
      canvas.removeEventListener("click", click);
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      map.dispose();
      renderer.dispose();
    };
  }, [kind, count, room]);
  return (
    <canvas className={"characters " + kind} aria-hidden="true" ref={ref} />
  );
}
