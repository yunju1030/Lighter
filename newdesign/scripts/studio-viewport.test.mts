import assert from "node:assert/strict";
import test from "node:test";
import { studioViewport } from "../lib/studio-viewport.ts";

const page = { x: 1700, y: -280, width: 480, height: 565 };
const row = { ...page, x: 0, width: 2180 };

test("a long flow opens on the selected page at a readable scale using the central pane", () => {
  const camera = studioViewport({ width: 720, height: 760 }, row, page, "entry");
  assert.equal(camera.zoom, 1);
  assert.equal(camera.x + (page.x + page.width / 2) * camera.zoom, 360);
  assert.ok(camera.y + page.y * camera.zoom >= 28);
});

test("a roomy pane frames the whole flow on entry with clear margins", () => {
  const area = { width: 1060, height: 710 };
  const both = { ...row, width: 1100 };
  const camera = studioViewport(area, both, { ...page, x: 0 }, "entry");
  assert.ok(camera.zoom >= 0.85 && camera.zoom <= 1);
  assert.ok(camera.x >= 27);
  assert.ok(camera.x + both.width * camera.zoom <= area.width - 27);
  assert.ok(camera.y + (both.y + both.height) * camera.zoom <= area.height - 25);
});

test("overview fits all pages even on a small pane, actual size keeps the selected page title visible", () => {
  const area = { width: 415, height: 375 };
  const overview = studioViewport(area, row, page, "overview");
  assert.ok(overview.zoom < 0.39);
  assert.ok(overview.x + row.width * overview.zoom <= area.width);
  const actual = studioViewport(area, row, page, "selected");
  assert.equal(actual.zoom, 1);
  assert.ok(actual.x + page.x > 0 && actual.y + page.y >= 18);
});
