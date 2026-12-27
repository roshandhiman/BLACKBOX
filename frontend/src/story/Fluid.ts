import { drawNightCity } from "./Sky";
import {
  DataTexture,
  RedFormat,
  LinearFilter,
  type MeshStandardMaterial,
  Vector2,
} from "three";

// A small incompressible velocity field carries a single reveal channel.
// Only the field is simulated at low resolution. The scene stays sharp.
export function fluid(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const mask = document.createElement("canvas");
  const m = mask.getContext("2d")!;
  const night = document.createElement("canvas");
  let image: ImageData;
  let cols = 0,
    rows = 0,
    scale = 1;
  let u: Float32Array, v: Float32Array, dye: Float32Array;
  let nextU: Float32Array, nextV: Float32Array, nextDye: Float32Array;
  let pressure: Float32Array, div: Float32Array;
  let previous: { x: number; y: number; t: number } | null = null;
  const reveal = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
  reveal.magFilter = LinearFilter;
  reveal.minFilter = LinearFilter;
  reveal.needsUpdate = true;
  const resolution = new Vector2();
  const strength = { value: 0 };
  let active = false;

  function resize(width: number, height: number) {
    scale = Math.min(196 / width, 164 / height);
    cols = mask.width = Math.max(8, Math.round(width * scale));
    rows = mask.height = Math.max(8, Math.round(height * scale));
    const size = cols * rows;
    image = m.createImageData(cols, rows);
    const field = () => new Float32Array(size);
    u = field();
    v = field();
    dye = field();
    nextU = field();
    nextV = field();
    nextDye = field();
    div = field();
    pressure = field();
    reveal.dispose();
    reveal.image = { data: new Uint8Array(size), width: cols, height: rows };
    reveal.needsUpdate = true;
    canvas.width = night.width = Math.round(width);
    canvas.height = night.height = Math.round(height);
    drawNight(night);
    previous = null;
    active = false;
    strength.value = 0;
  }

  function move(clientX: number, clientY: number) {
    const x = clientX * scale,
      y = clientY * scale,
      t = performance.now();
    const prev = previous;
    previous = { x, y, t };
    if (!prev || t - prev.t > 230) {
      const radius = Math.max(2.2, Math.min(cols, rows) * 0.034);
      for (
        let j = Math.max(1, Math.floor(y - radius));
        j < Math.min(rows - 1, y + radius);
        j++
      ) {
        for (
          let i = Math.max(1, Math.floor(x - radius));
          i < Math.min(cols - 1, x + radius);
          i++
        ) {
          const k = i + j * cols;
          dye[k] = Math.max(
            dye[k],
            0.5 *
              Math.exp(
                (-2 * ((i - x) ** 2 + (j - y) ** 2)) / (radius * radius),
              ),
          );
        }
      }
      active = true;
      return;
    }
    const dx = x - prev.x,
      dy = y - prev.y,
      len = Math.hypot(dx, dy);
    if (len < 0.08) return;
    const speed = Math.min(1, (len / Math.max(3, t - prev.t)) * 1.8);
    const r = Math.max(
      2.6,
      Math.min(cols, rows) * (0.034 + 0.081 * Math.sqrt(speed)),
    );
    const weight = 1 / (r * r);
    const vx = dx / len,
      vy = dy / len;
    const x0 = Math.max(1, Math.floor(Math.min(x, prev.x) - r * 1.55));
    const x1 = Math.min(cols - 2, Math.ceil(Math.max(x, prev.x) + r * 1.55));
    const y0 = Math.max(1, Math.floor(Math.min(y, prev.y) - r * 1.55));
    const y1 = Math.min(rows - 2, Math.ceil(Math.max(y, prev.y) + r * 1.55));
    // Deposit along the entire pointer segment, even on a fast sweep.
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const k = j * cols + i;
        const along = Math.max(
          0,
          Math.min(len, (i - prev.x) * vx + (j - prev.y) * vy),
        );
        const a = i - prev.x - along * vx,
          b = j - prev.y - along * vy;
        const f = Math.exp(-2.55 * (a * a + b * b) * weight);
        const impulse = f * Math.min(2.8, 0.27 * len);
        const curl = (a * vy - b * vx) / r;
        u[k] += impulse * (vx + vy * curl - (0.18 * a) / r);
        v[k] += impulse * (vy - vx * curl - (0.18 * b) / r);
        dye[k] = Math.min(1, dye[k] + f * Math.min(1.3, 0.34 + len * 0.27));
      }
    active = true;
  }

  function sample(grid: Float32Array, x: number, y: number) {
    const i = x | 0,
      j = y | 0,
      k = i + j * cols,
      fx = x - i,
      fy = y - j;
    return (
      (grid[k] * (1 - fx) + grid[k + 1] * fx) * (1 - fy) +
      (grid[k + cols] * (1 - fx) + grid[k + cols + 1] * fx) * fy
    );
  }
  function advance(dt: number) {
    const n = cols;
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1, k = y * n + 1; x < n - 1; x++, k++) {
        div[k] = (u[k + 1] - u[k - 1] + v[k + n] - v[k - n]) * 0.5;
        pressure[k] *= 0.6;
      }
    for (let pass = 0; pass < 9; pass++) {
      for (let y = 1; y < rows - 1; y++)
        for (let x = 1, k = y * n + 1; x < n - 1; x++, k++) {
          pressure[k] =
            (pressure[k - 1] +
              pressure[k + 1] +
              pressure[k - n] +
              pressure[k + n] -
              div[k]) *
            0.25;
        }
    }
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1, k = y * n + 1; x < n - 1; x++, k++) {
        u[k] = Math.max(
          -4,
          Math.min(4, u[k] - 0.5 * (pressure[k + 1] - pressure[k - 1])),
        );
        v[k] = Math.max(
          -4,
          Math.min(4, v[k] - 0.5 * (pressure[k + n] - pressure[k - n])),
        );
      }
    const step = Math.min(1.4, dt * 54);
    const decay = Math.exp(-dt * 1.42),
      drag = Math.exp(-dt * 2.5);
    const data = reveal.image.data;
    let peak = 0;
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1, k = y * n + 1; x < n - 1; x++, k++) {
        const sx = Math.max(0.01, Math.min(n - 1.01, x - u[k] * step));
        const sy = Math.max(0.01, Math.min(rows - 1.01, y - v[k] * step));
        nextU[k] = sample(u, sx, sy) * drag;
        nextV[k] = sample(v, sx, sy) * drag;
        const d = (nextDye[k] = sample(dye, sx, sy) * decay);
        peak = Math.max(peak, d);
        const a = Math.min(1, Math.max(0, (d - 0.055) / 0.28));
        const alpha = Math.round(255 * a * a * (3 - 2 * a));
        data[k] = image.data[4 * k + 3] = alpha;
      }
    [u, nextU] = [nextU, u];
    [v, nextV] = [nextV, v];
    [dye, nextDye] = [nextDye, dye];
    active = peak > 0.056;
  }

  function draw(dt: number, amount: number) {
    if (!active || !amount) {
      if (strength.value) ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (active) {
        u.fill(0);
        v.fill(0);
        dye.fill(0);
        pressure.fill(0);
        active = false;
      }
      strength.value = 0;
      if (!amount) previous = null;
      return;
    }
    advance(dt);
    strength.value = amount;
    reveal.needsUpdate = true;
    m.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = "copy";
    ctx.globalAlpha = amount;
    ctx.drawImage(night, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0, canvas.width, canvas.height);
  }

  // Sample exactly the same screen-space field on every glossy surface.
  // Preserve highlights and change the materials that lie inside the reveal.
  function shade(material: MeshStandardMaterial) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uReveal = { value: reveal };
      shader.uniforms.uSize = { value: resolution };
      shader.uniforms.uNight = strength;
      shader.fragmentShader =
        "uniform sampler2D uReveal; uniform vec2 uSize; uniform float uNight;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        vec2 st=gl_FragCoord.xy/uSize;
        float amount=uNight*texture2D(uReveal,vec2(st.x,1.0-st.y)).r;
        vec3 blueHour=outgoingLight.brg*vec3(.28,1.08,1.7)+vec3(.015,.003,.065);
        blueHour+=vec3(.78,.45,.12)*smoothstep(1.17,2.7,max(outgoingLight.r,outgoingLight.b));
        outgoingLight=mix(outgoingLight,blueHour,amount);
        #include <opaque_fragment>
      `,
        );
    };
  }
  return {
    resize,
    move,
    draw,
    shade,
    resolution,
    leave() {
      previous = null;
    },
    dispose() {
      reveal.dispose();
    },
  };
}
export type Fluid = ReturnType<typeof fluid>;

function drawNight(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!,
    w = canvas.width,
    h = canvas.height;
  c.fillStyle = "#100f46";
  c.fillRect(0, 0, w, h);
  let seed = 54;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Diffuse nebula and small points of light, painted once per resize.
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 76; i++) {
    const x = rand() * w,
      y = h * (0.22 + (0.47 * x) / w + 0.42 * (rand() - 0.5));
    const r = (0.055 + rand() * 0.21) * h;
    const light = c.createRadialGradient(x, y, 0, x, y, r);
    light.addColorStop(0, i % 3 ? "#3423a21a" : "#ce237e22");
    light.addColorStop(1, "#17113c00");
    c.fillStyle = light;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < (w * h) / 540; i++) {
    const x = rand() * w,
      y = rand() * h,
      r = rand();
    c.fillStyle = r > 0.95 ? "#fffdfb" : r > 0.65 ? "#9cd8feab" : "#d2dcff66";
    c.fillRect(x, y, r + 0.43, r + 0.43);
    if (r > 0.987) {
      c.fillRect(x - 2.5, y, 6, 1);
      c.fillRect(x, y - 2.5, 1, 6);
    }
  }
  c.globalCompositeOperation = "source-over";
  drawNightCity(c, w, h);
}
