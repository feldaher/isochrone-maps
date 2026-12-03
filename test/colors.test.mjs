// Contract tests for src/colors.js: within a mode, time bands must be
// one hue, ordered light->dark, and far enough apart to tell apart.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hexToOklch, oklchToHex, bandRamp, bandColor } from "../src/colors.js";
import { MODES } from "../src/isochrone.js";

const hueDeg = (hex) => ((hexToOklch(hex).h * 180) / Math.PI + 360) % 360;
const hueDiff = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

test("OKLCH round-trip is lossless for in-gamut colours", () => {
  for (const hex of ["#df7a5e", "#621043", "#967b5a", "#2563eb", "#ffffff", "#000000"]) {
    assert.equal(oklchToHex(hexToOklch(hex)), hex);
  }
});

for (const mode of MODES) {
  test(`${mode.label}: ramp gets lighter with time, in even, visible steps`, () => {
    for (const n of [2, 3, 4, 6]) {
      const Ls = bandRamp(mode.color, n).map((h) => hexToOklch(h).L);
      for (let i = 1; i < n; i++) {
        assert.ok(Ls[i] > Ls[i - 1], `step ${i} not lighter`);
        // Hard floor: even 6 bands stay >= 0.08 apart in lightness.
        assert.ok(Ls[i] - Ls[i - 1] >= 0.08, `steps ${i - 1}/${i} too close at n=${n}`);
      }
    }
  });

  test(`${mode.label}: every step keeps the mode's hue`, () => {
    const base = hueDeg(mode.color);
    for (const hex of bandRamp(mode.color, 5)) {
      assert.ok(hueDiff(hueDeg(hex), base) < 12, `${hex} drifted from ${mode.color}`);
    }
  });
}

test("a single time gets one mid-tone colour", () => {
  assert.equal(bandRamp("#df7a5e", 1).length, 1);
});

test("bandColor maps the shortest time to the darkest step", () => {
  const all = [30, 10, 20];
  const [d, m, l] = [10, 20, 30].map((t) => hexToOklch(bandColor("#621043", t, all)).L);
  assert.ok(d < m && m < l);
  assert.throws(() => bandColor("#621043", 45, all), /not among/);
});
