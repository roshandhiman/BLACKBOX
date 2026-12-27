import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { colors, television } from "./Television";
import type { Cast } from "./sequence";

// Minimal pixel version for browsers where WebGL is unavailable.
function flat(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  return {
    resize(w: number, h: number) {
      canvas.width = w;
      canvas.height = h;
    },
    render(cast: Cast) {
      c.clearRect(0, 0, canvas.width, canvas.height);
      cast.forEach(({ x, y, width, roll, yaw, mood }, i) => {
        if (width < 1) return;
        c.save();
        c.translate(x, y);
        c.rotate(-roll);
        const k = width / 30;
        c.scale(k * (0.52 + 0.48 * Math.abs(Math.cos(yaw))), k);
        function rect(
          x: number,
          y: number,
          w: number,
          h: number,
          color: string,
        ) {
          c.fillStyle = color;
          c.fillRect(x, y, w, h);
        }
        rect(0, -15, 1, 5, "#898991");
        rect(-1, -16, 3, 3, colors[i]);
        rect(-15, -4, 30, 7, colors[i]);
        rect(-11, -11, 22, 22, colors[i]);
        rect(-13, -9, 26, 18, colors[i]);
        rect(-11, -8, 22, 16, "#16151e");
        for (const d of [-1, 1]) {
          rect(d * 7 - 2, 11, 5, 2, "#585964");
          const eye = i === 4 ? "#ff3030" : "#fff0df";
          rect(d * 5 - 1, -4, 3, mood === "glad" || i === 4 ? 2 : 5, eye);
          if (mood === "glad" || i === 4) rect(d * 5 - 2, -3, 5, 1, eye);
          if (i !== 4) rect(d * 7 - 1, 2, 3, 1, "#ff7052");
        }
        rect(-2, 3, 4, 1, i === 4 ? "#fa2413" : "#fff0df");
        c.restore();
      });
    },
    dispose() {},
  };
}

export function buildStage(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!gl) return flat(canvas);
  const renderer = new WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new Scene();
  const camera = new OrthographicCamera(0, 1, 1, 0, 0.1, 5000);
  camera.position.z = 2500;
  scene.add(new HemisphereLight(0xfff5ed, 0xb8b4cd, 1.44));
  for (const [color, intensity, x, y, z] of [
    [0xffead2, 2.35, -3, 6, 4],
    [0xb2d8ff, 1.1, 5, 1, 3],
    [0xffebc8, 3, 2, 3, -4],
  ]) {
    const source = new DirectionalLight(color, intensity);
    source.position.set(x, y, z);
    scene.add(source);
  }
  const actors = colors.map((_, i) => television(i));
  for (const actor of actors) scene.add(actor.body);
  return {
    resize(w: number, h: number) {
      renderer.setSize(w, h, false);
      camera.right = w;
      camera.top = h;
      camera.updateProjectionMatrix();
    },
    render(cast: Cast) {
      actors.forEach(({ body, emotion }, i) => {
        const p = cast[i];
        body.visible = p.width > 1;
        if (!body.visible) return;
        emotion(p.mood);
        body.position.set(p.x, camera.top - p.y, 0);
        body.rotation.set(p.tilt, p.yaw, p.roll, "ZXY");
        body.scale.setScalar(p.width / 2.18);
      });
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
