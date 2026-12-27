// Deterministic layers keep the city still when the reader stops scrolling.
function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
type Surface = CanvasRenderingContext2D;
function stars(ctx: Surface, w: number, h: number) {
  const random = randomSequence(99);
  for (let n = 0; n < (w * h) / 470; n++) {
    const x = Math.floor(random() * w),
      y = Math.floor(random() * h);
    const bright = random();
    ctx.fillStyle =
      bright > 0.974
        ? "#e77443"
        : bright > 0.91
          ? "#a6a6a7"
          : bright > 0.55
            ? "#44444a"
            : "#2c2c31";
    ctx.fillRect(x, y, 1, 1);
    if (bright > 0.968) {
      ctx.fillRect(x - 1, y, 3, 1);
      ctx.fillRect(x, y - 1, 1, 3);
      if (bright > 0.99) {
        ctx.fillRect(x - 2, y, 5, 1);
        ctx.fillRect(x, y - 2, 1, 5);
      }
    }
  }
}

function skyline(ctx: Surface, w: number, h: number, layer: number) {
  const random = randomSequence(207 + layer);
  const tones = ["#202127", "#17181e", "#0e0e13"];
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
      ctx.fillStyle = "#c35232";
      ctx.fillRect(x + 2, y - antenna, 1, 1);
    }
    for (let j = y + 2; j < h - 1; j += 3) {
      for (let k = x + 1; k < x + width - 1; k += 3) {
        const light = random();
        if (light < 0.5) continue;
        ctx.fillStyle =
          light > 0.985
            ? "#fd7944"
            : light > 0.95
              ? "#9e4b32"
              : ["#2b2d36", "#24252c", "#1d1e24"][layer];
        ctx.fillRect(k, j, random() > 0.8 ? 2 : 1, 1);
      }
    }
    x += width + Math.floor(random() * 2);
  }
}

function cables(ctx: Surface, w: number, h: number) {
  const pole = Math.floor(w * 0.084),
    top = Math.floor(h * 0.726);
  ctx.fillStyle = "#060609";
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

export function drawSky(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
) {
  const scale = Math.max(2.1, Math.min(4, width / 465));
  const w = (canvas.width = Math.ceil(width / scale));
  const h = (canvas.height = Math.ceil(height / scale));
  const ctx = canvas.getContext("2d")!;
  if (canvas.dataset.sky === "stars") {
    stars(ctx, w, h);
    return;
  }
  for (let i = 0; i < 3; i++) skyline(ctx, w, h, i);
  cables(ctx, w, h);
}
