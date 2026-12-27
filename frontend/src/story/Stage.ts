import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PMREMGenerator,
  OrthographicCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { sculptures, type View } from "./Sculptures";
import { colors, television } from "./Television";
import type { Fluid } from "./Fluid";
import type { Cast } from "./sequence";

// Minimal pixel version for browsers where WebGL is unavailable.
function flat(canvas: HTMLCanvasElement) {
  canvas.dataset.flat = "true";
  const c = canvas.getContext("2d")!;
  return {
    resize(w: number, h: number) {
      canvas.width = w;
      canvas.height = h;
    },
    render(cast: Cast, view: View) {
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.save();
      c.translate(
        canvas.width / 2,
        canvas.height * (canvas.width / canvas.height <= 1.02 ? 0.51 : 0.46) -
          view.scroll,
      );
      c.rotate(-0.06);
      c.font =
        "bold " +
        Math.min(canvas.width * 0.173, canvas.height * 0.26) +
        "px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = "#582ac9";
      c.fillText("BLACKBOX", 0, 5);
      c.fillStyle = "white";
      c.fillText("BLACKBOX", 0, 0);
      c.restore();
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
        for (const d of [-1, 1]) rect(d * 7 - 2, 11, 5, 2, "#585964");
        c.translate(cast[i].gazeX * 2, cast[i].gazeY * 1.4);
        for (const d of [-1, 1]) {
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

export function buildStage(canvas: HTMLCanvasElement, reveal: Fluid) {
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
  renderer.setPixelRatio(Math.min(1.65, window.devicePixelRatio || 1));
  const scene = new Scene();
  const studio = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  const lighting = pmrem.fromScene(studio, 0.025);
  scene.environment = lighting.texture;
  scene.environmentIntensity = 0.68;
  studio.dispose();
  pmrem.dispose();
  const props = sculptures();
  scene.add(props.group);
  const camera = new OrthographicCamera(0, 1, 1, 0, 0.1, 5000);
  camera.position.z = 2500;
  scene.add(new HemisphereLight(0xfff5ed, 0x8884ed, 0.69));
  for (const [color, intensity, x, y, z] of [
    [0xfff7fc, 1.52, -3, 6, 4],
    [0x96cdff, 0.84, 5, 1, 3],
    [0xffebc8, 3, 2, 3, -4],
  ]) {
    const source = new DirectionalLight(color, intensity);
    source.position.set(x, y, z);
    scene.add(source);
  }
  const actors = colors.map((_, i) => television(i));
  for (const actor of actors) scene.add(actor.body);
  scene.traverse((object) => {
    if (object instanceof Mesh) reveal.shade(object.material);
  });
  return {
    resize(w: number, h: number) {
      renderer.setSize(w, h, false);
      renderer.getDrawingBufferSize(reveal.resolution);
      camera.right = w;
      camera.top = h;
      camera.updateProjectionMatrix();
    },
    render(cast: Cast, view: View) {
      props.render(camera.right, camera.top, view);
      actors.forEach(({ body, emotion }, i) => {
        const p = cast[i];
        body.visible = p.width > 1;
        if (!body.visible) return;
        emotion(p.mood, p.gazeX, p.gazeY, p.blink);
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
      lighting.dispose();
      renderer.dispose();
    },
  };
}
