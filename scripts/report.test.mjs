import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const vite = await createServer({
  root: "frontend",
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { default: Report } = await vite.ssrLoadModule(
  "/src/workspace/Report.tsx",
);
const render = (text) => renderToStaticMarkup(createElement(Report, { text }));

test("saved inline comparisons preserve all rows and surrounding prose", () => {
  const rows = ["ASUS", "Lenovo", "Acer", "HP", "Dell"].map(
    (name) => "| " + name + " | i5 | RTX | 16GB | 512GB | 144Hz | 90Wh |",
  );
  const html = render(
    "Comparison Table: | Laptop | CPU | GPU | RAM | Storage | Display | Battery | |---|---|---|---|---|---|---| " +
      rows.join(" ") +
      " Verify prices.",
  );
  assert.match(html, /Comparison Table:/);
  assert.equal(html.match(/<td>/g)?.length, 35);
  assert.match(html, /<\/table>[\s\S]*<p>Verify prices\.<\/p>/);
});
test("normal Markdown and literal pipes survive", () => {
  const html = render(
    "## Options\n\n| A | B |\n|---|---|\n| one | two |\n\nleft | right",
  );
  assert.match(html, /<h2>Options/);
  assert.match(html, /<td>two/);
  assert.match(html, /left \| right/);
});
test("report content cannot embed trackers or executable links", () => {
  const html = render(
    "![sample](https://example.com/pixel) [click](javascript:alert) <script>alert()</script> [Source](https://example.org)",
  );
  assert.doesNotMatch(html, /<img|javascript:|<script|pixel/);
  assert.match(html, /href="https:\/\/example.org"/);
});
