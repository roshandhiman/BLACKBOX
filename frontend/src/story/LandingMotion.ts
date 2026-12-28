import { fluid } from "./Fluid";
import { drawSky } from "./Sky";
import { buildStage } from "./Stage";
import { animateCast, bank, ease, poses, progressAt } from "./sequence";
import { signals } from "./signals";

export function mountMotion(root: HTMLElement) {
  const get = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const scene = get(".sky");
  const backdrops = get(".backdrops");
  const night = fluid(get<HTMLCanvasElement>(".ink"));
  const stageCanvas = get<HTMLCanvasElement>(".stage");
  const stage = buildStage(stageCanvas, night);
  const links = get<HTMLCanvasElement>(".links");

  const explore = get(".down");
  const intro = get(".intro");
  const phrases = Array.from(root.querySelectorAll<HTMLElement>(".phrase"));
  const quiet = matchMedia("(prefers-reduced-motion: reduce)");

  let previous = 0,
    speed = 0;
  let w = 0,
    h = 0,
    request = 0,
    lastFrame = 0,
    time = 0;
  let mx = 0,
    my = 0,
    active = false,
    x = 0,
    y = 0,
    attention = 0;
  let selected = -1,
    tapped = -10,
    overLink = false,
    dirty = true;
  let cast: ReturnType<typeof poses> = [];
  let positions: number[] = [];
  function hit(px: number, py: number) {
    return cast.findIndex(
      (p) => p.width > 12 && Math.hypot(px - p.x, py - p.y) < p.width * 0.52,
    );
  }
  function pointer(e: PointerEvent) {
    if (quiet.matches) return;
    if (window.scrollY < h * 0.7) night.move(e.clientX, e.clientY);
    mx = e.clientX;
    my = e.clientY;
    active = true;
    overLink = !!(e.target instanceof Element && e.target.closest("a,button"));

    dirty = true;
  }
  function tap(e: PointerEvent) {
    pointer(e);
    if (quiet.matches || overLink || e.button !== 0) return;
    selected = hit(mx, my);
    if (selected !== -1) tapped = time;
  }
  function leave() {
    active = false;
    night.leave();
    root.classList.remove("over-agent");
  }
  function paint(now: number) {
    request = 0;
    if (document.hidden) return;
    const still = quiet.matches;
    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    if (!still) request = requestAnimationFrame(paint);
    // Ease back to 30 fps at rest.
    if (!dirty && !still && dt < 0.03 && time - tapped > 1) return;
    lastFrame = now;
    time = still ? 0 : time + dt;
    const follow = 1 - Math.exp(-dt * 10);
    attention += ((active ? 1 : 0) - attention) * follow;
    x += ((active ? (mx / w) * 2 - 1 : 0) - x) * follow;
    y += ((active ? (my / h) * 2 - 1 : 0) - y) * follow;
    if (still) {
      x = 0;
      y = 0;
      attention = 0;
    }
    const scroll = Math.max(0, window.scrollY);
    const distance = scroll / h;
    const t = progressAt(distance);
    speed = still ? 0 : bank(speed, distance - previous, dt);
    previous = distance;
    const drift = still ? 0 : Math.min(distance, 0.49) * 0.64 * h;
    night.draw(dt, still ? 0 : 1 - ease((distance - 0.16) / 0.54));
    cast = poses(still ? Math.round(t) : t, w, h, still);
    if (!still) {
      const pop =
        time - tapped < 0.76 ? Math.sin(((time - tapped) / 0.76) * Math.PI) : 0;
      animateCast(cast, t, time, x, y, attention, pop, selected);
      cast.forEach((p, i) => {
        p.roll += speed * (i % 2 ? -0.15 : 0.14);
        p.tilt += speed * 0.12;
        p.width *= 1 + Math.abs(speed) * 0.042;
      });
      root.classList.toggle(
        "over-agent",
        active && !overLink && hit(mx, my) >= 0,
      );
    }
    if (dirty) {
      backdrops.style.transform = "translate3d(0," + -scroll + "px,0)";
      intro.style.transform = "translate3d(0," + drift + "px,0)";
      explore.style.opacity = String(1 - ease(distance * 3.6));
      explore.style.visibility = distance >= 0.28 ? "hidden" : "visible";
      const compact = w / h <= 1.02 || (w < 770 && w / h <= 1.32);
      const fade = compact
        ? ease((distance - 0.34) / 0.2)
        : ease((distance - 0.54) / 0.26);
      intro.style.opacity = String(1 - fade);
      intro.inert = fade === 1;
      phrases.forEach((el, i) => {
        const top = positions[i] - distance;
        // Copy is already on the page when it enters the viewport.
        // Only the letter offsets and the tilt follow the scroll position.
        const enter = ease((1.24 - top) / 0.61);
        const exit = ease((0.3 - top) / 0.56);
        el.style.setProperty(
          "--draw",
          String(still ? 1 : ease((1.08 - top) / 0.85)),
        );
        el.style.opacity = "1";
        el.style.setProperty("--reveal", String(still ? 1 : enter));
        el.style.setProperty("--exit", String(still ? 0 : exit));
      });
      scene.style.setProperty(
        "--rise",
        String(ease(distance * 1.6) * (1 - ease(distance - 3.58))),
      );
      dirty = false;
    }
    scene.style.setProperty("--dx", x * 20 + "px");
    scene.style.setProperty("--dy", y * 15 + "px");
    scene.style.setProperty("--bank", String(speed));
    scene.style.setProperty("--flow", String(still ? 0 : t));
    scene.style.setProperty(
      "--approved",
      String(still ? 1 : ease((t - 4.1) / 0.87)),
    );
    signals(links, cast, t, time, selected, time - tapped, still, w, h);
    stage.render(cast, {
      x,
      y,
      seconds: time,
      scroll: scroll - drift,
      progress: still ? Math.round(t) : t,
      distance,
      speed,
      still,
    });
  }
  function update() {
    dirty = true;
    if (!request) request = requestAnimationFrame(paint);
  }
  function resize() {
    const width = scene.clientWidth,
      height = scene.clientHeight;
    if (!width || !height) return;
    if (width !== w || height !== h) {
      w = width;
      h = height;
      stage.resize(w, h);
      night.resize(w, h);
      const ratio = Math.min(1.5, devicePixelRatio || 1);
      links.width = Math.round(w * ratio);
      links.height = Math.round(h * ratio);
      links
        .getContext("2d")!
        .setTransform(links.width / w, 0, 0, links.height / h, 0, 0);
      previous = window.scrollY / h;
      drawSky(scene, w, h);
    }
    positions = phrases.map((p) => p.offsetTop / h);
    if (quiet.matches) {
      leave();
      tapped = -10;
      selected = -1;
    }
    update();
  }
  function restore() {
    stage.resize(w, h);
    update();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(scene);
  phrases.forEach((p) => observer.observe(p));
  window.addEventListener("pointermove", pointer, { passive: true });
  window.addEventListener("pointerdown", tap, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  window.addEventListener("blur", leave);
  window.addEventListener("scroll", update, { passive: true });
  document.addEventListener("visibilitychange", update);
  quiet.addEventListener("change", resize);
  stageCanvas.addEventListener("webglcontextrestored", restore);
  resize();
  return () => {
    observer.disconnect();
    window.removeEventListener("pointermove", pointer);
    window.removeEventListener("pointerdown", tap);
    document.documentElement.removeEventListener("pointerleave", leave);
    window.removeEventListener("blur", leave);
    window.removeEventListener("scroll", update);
    document.removeEventListener("visibilitychange", update);
    quiet.removeEventListener("change", resize);
    stageCanvas.removeEventListener("webglcontextrestored", restore);
    cancelAnimationFrame(request);
    stage.dispose();
    night.dispose();
  };
}
