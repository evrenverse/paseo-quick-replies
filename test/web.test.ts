import { test } from "node:test";
import assert from "node:assert/strict";
import type { Fit } from "../client/pills.ts";
import { watchTrack } from "../client/web.ts";

test("the row width comes from the track's parent, which grows with the window", (t) => {
  const observed: unknown[] = [];
  let resize = () => {};
  const global = globalThis as { ResizeObserver?: unknown };
  const before = global.ResizeObserver;
  t.after(() => void (global.ResizeObserver = before));
  global.ResizeObserver = class {
    constructor(callback: () => void) {
      resize = callback;
    }
    observe(target: unknown) {
      observed.push(target);
    }
    disconnect() {}
  };
  // The track sizes to its pills; only its parent follows the window.
  const area = { clientWidth: 500 };
  const pills = {};
  const track = { scrollWidth: 300, clientWidth: 300, parentElement: area, firstElementChild: pills };
  const icon = { closest: (selector: string) => (selector === '[data-testid="composer-track-scroll"]' ? track : null) };
  const fits: Fit[] = [];
  watchTrack(icon, (fit) => fits.push(fit));
  assert.ok(observed.includes(area) && observed.includes(track) && observed.includes(pills));
  resize();
  area.clientWidth = 900;
  resize();
  track.scrollWidth = 1000;
  track.clientWidth = 900;
  resize();
  assert.deepEqual(fits, [
    { overflow: false, width: 500 },
    { overflow: false, width: 900 },
    { overflow: true, width: 900 },
  ]);
});
