function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
type Surface = CanvasRenderingContext2D;
function skyline(
  ctx: Surface,
  w: number,
  h: number,
  layer: number,
  night = false,
) {
  const random = randomSequence(207 + layer);
  const tones = night
    ? ["#372e84", "#211864", "#12103d"]
    : ["#a4e3fc", "#6fbff3", "#4396e5"];
  for (let x = -4; x < w;) {
    const side = Math.abs(x / w - 0.5) * 2;
    const width = Math.floor((3 + random() * 10) * (1 + 0.5 * layer));
    const height = Math.round(
      (0.34 + 0.66 * side) * h * (0.1 + random() * 0.17 - layer * 0.043),
    );
    const y = h - height;
    ctx.fillStyle = tones[layer];
    ctx.fillRect(x, y, width, height);
    ctx.fillRect(x + 1, y - 2, width - 3, 3);
    if (random() > 0.55) ctx.fillRect(x + 2, y - 4, Math.max(1, width - 6), 3);
    if (random() > 0.77) {
      const antenna = Math.round(3 + random() * 9);
      ctx.fillRect(x + 2, y - antenna, 1, antenna);
      ctx.fillStyle = "#ff6b98";
      ctx.fillRect(x + 2, y - antenna, 1, 1);
    }
    for (let j = y + 2; j < h - 1; j += 3) {
      for (let k = x + 1; k < x + width - 1; k += 3) {
        const light = random();
        if (light < 0.5) continue;
        ctx.fillStyle =
          light > 0.985
            ? "#fffbd6"
            : light > 0.95
              ? "#fff8fa"
              : (night
                  ? ["#5142aa", "#342886", "#2d2564"]
                  : ["#c5f0ff", "#a9e2ff", "#83c9fd"])[layer];
        ctx.fillRect(k, j, random() > 0.8 ? 2 : 1, 1);
      }
    }
    x += width + Math.floor(random() * 2);
  }
}

function cables(ctx: Surface, w: number, h: number) {
  const pole = Math.floor(w * 0.084),
    top = Math.floor(h * 0.726);
  ctx.fillStyle = "#376ad2";
  ctx.fillRect(pole - 1, top, 3, h);
  for (const off of [2, 7]) {
    ctx.fillRect(pole - 10, top + off, 22, 2);
    for (let i = -8; i <= 10; i += 6)
      ctx.fillRect(pole + i, top + off - 2, 1, 3);
  }
  for (const [k, off] of [
    [0.31, 1],
    [0.37, 2],
    [0.46, 6],
    [0.48, 8],
  ]) {
    for (let x = 0; x < w * 0.45; x++) {
      const t = (x - pole) / (w * 0.33);
      const y =
        x < pole
          ? top + off + (x - pole) * 0.09
          : top + off + h * (t * 0.23 + k * t * (1 - t) * 1.6);
      ctx.fillRect(x, Math.round(y), 1, 1);
    }
  }
}

// Cache two banks of clouds. Noise breaks up the outline and its derivative
// gives the clouds a sunlit edge without doing per-pixel work on every frame.
function clouds(canvas: HTMLCanvasElement, seed: number, w: number, h: number) {
  const width = (canvas.width = Math.min(1280, Math.round(w * 0.87)));
  const height = (canvas.height = Math.min(1000, Math.round(h * 0.87)));
  const c = canvas.getContext("2d")!;
  const image = c.createImageData(width, height);
  const rand = randomSequence(seed);
  const field = Float32Array.from({ length: 256 * 256 }, rand);
  const value = (x: number, y: number) => field[(x & 255) + ((y & 255) << 8)];
  const smooth = (u: number) => u * u * (3 - 2 * u);
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = smooth(x - i),
      v = smooth(y - j);
    return (
      (1 - v) * (value(i, j) * (1 - u) + value(i + 1, j) * u) +
      v * (value(i, j + 1) * (1 - u) + value(i + 1, j + 1) * u)
    );
  }
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const prev = new Float32Array(width);
  for (let j = 0; j < height; j++) {
    const v = j / height;
    for (let i = 0; i < width; i++) {
      const u = i / width,
        idx = (i + j * width) * 4;
      const side = Math.abs(u - 0.5) * 2;
      const base =
        seed === 71
          ? Math.max(
              v * 1.34 + side * 0.39 - 1.32,
              side * 0.75 - v * 1.26 - 0.37,
            )
          : Math.max(
              side * 0.8 + v * 0.58 - 1.06,
              side * 0.67 - v * 0.72 - 0.58,
            );
      if (base < -0.38) continue;
      let sum = base;
      for (let f = 4, weight = 0.52; f <= 256; f *= 2.07, weight *= 0.52) {
        sum += weight * (noise((u * f * w) / h, v * f) - 0.5);
      }
      const light = clamp(
        0.76 +
          Math.max(0, 0.18 - sum) * 1.7 +
          Math.min(0.2, (sum - prev[i]) * height * 0.042) -
          sum * 0.9,
      );
      prev[i] = sum;
      image.data[idx] = 160 + light * 95;
      image.data[idx + 1] = 199 + light * 56;
      image.data[idx + 2] = 255;
      image.data[idx + 3] = 255 * smooth(clamp(sum * 6.4 + 0.39));
    }
  }
  c.putImageData(image, 0, 0);
}

export function drawSky(root: HTMLElement, width: number, height: number) {
  const layers = root.querySelectorAll<HTMLCanvasElement>(".clouds");
  clouds(layers[0], 71, width, height);
  clouds(layers[1], 127, width, height);
  const city = root.querySelector<HTMLCanvasElement>(".city")!;
  const scale = Math.max(2.1, Math.min(4, width / 465));
  const w = (city.width = Math.ceil(width / scale)),
    h = (city.height = Math.ceil(height / scale));
  const c = city.getContext("2d")!;
  for (let i = 0; i < 3; i++) skyline(c, w, h, i);
  cables(c, w, h);
}

export function drawNightCity(c: Surface, width: number, height: number) {
  const city = document.createElement("canvas");
  const scale = Math.max(2.1, Math.min(4, width / 465));
  const w = (city.width = Math.ceil(width / scale)),
    h = (city.height = Math.ceil(height / scale));
  const ctx = city.getContext("2d")!;
  for (let i = 0; i < 3; i++) skyline(ctx, w, h, i, true);
  cables(ctx, w, h);
  c.imageSmoothingEnabled = false;
  c.drawImage(city, -width * 0.04, height * 0.04, width * 1.08, height);
}
