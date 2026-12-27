import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Only the pure timeline is needed. No browser, keys or database are required.
const src = readFileSync(
  new URL("../frontend/src/story/sequence.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(src, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  },
});
const { poses, last, progressAt, offsets, animateCast } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
);
const frame = (t) => poses(t, 1440, 900, false);
const visible = (t) => frame(t).filter((p) => p.width > 1);
test("ATLAS turns twice and reduced motion disables the turns", () => {
  assert.ok(frame(0.94)[0].yaw - frame(0)[0].yaw > 4 * Math.PI);
  assert.ok(Math.abs(poses(0.94, 1440, 900, true)[0].yaw) < 1);
});
test("the intruder approaches, gets ejected and cannot appear in the final team", () => {
  assert.equal(visible(0).length, 1);
  assert.equal(visible(1).length, 3);
  assert.equal(frame(3)[4].mood, "angry");
  assert.ok(frame(3)[4].width > 0);
  assert.equal(frame(4)[4].width, 0);
  assert.equal(visible(last).length, 4);
  assert.ok(visible(last).every((p) => p.mood === "glad"));
});
test("scroll reversal restores the previous frame", () => {
  const before = frame(2.27);
  frame(5.55);
  assert.deepEqual(frame(2.27), before);
});
for (const [w, h] of [
  [320, 568],
  [390, 844],
  [768, 1024],
  [667, 375],
  [1160, 994],
  [1440, 900],
  [1920, 1080],
]) {
  test("landing page agents stay within " + w + " × " + h, () => {
    for (let i = 0; i <= last; i++) {
      for (const p of poses(i, w, h, false)) {
        if (p.width < 1) continue;
        assert.ok(
          p.x - p.width * 0.52 >= 0 && p.x + p.width * 0.52 <= w,
          "horizontal, pose " + i,
        );
        assert.ok(
          p.y - p.width * 0.63 >= 0 && p.y + p.width * 0.49 <= h,
          "vertical, pose " + i,
        );
      }
    }
  });
}
test("the TV turns its case and face toward both sides of the viewport", () => {
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      const cast = frame(0);
      animateCast(cast, 0, 1, x, y, 1, 0, -1);
      assert.equal(Math.sign(cast[0].yaw), x);
      assert.equal(Math.sign(cast[0].gazeX), x);
      assert.equal(Math.sign(cast[0].tilt), y);
      assert.equal(Math.sign(cast[0].gazeY), y);
    }
  }
});
test("tapping one agent changes only its expression, then it settles", () => {
  const cast = frame(1);
  animateCast(cast, 1, 0, 0, 0, 0, 1, 2);
  assert.equal(cast[2].mood, "glad");
  assert.equal(cast[0].mood, "awake");
  const after = frame(1);
  animateCast(after, 1, 1, 0, 0, 0, 0, 2);
  assert.equal(after[2].mood, "awake");
});
test("scroll offsets align to formations and clamp overscroll", () => {
  assert.equal(progressAt(-0.2), 0);
  offsets.forEach((y, index) => assert.equal(progressAt(y), index));
  assert.equal(progressAt(8), last);
  assert.equal(offsets.length, last + 1);
});
