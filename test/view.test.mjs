// Legend filtering: modes and durations hide independently.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isVisible, toggle } from "../src/view.js";

const none = new Set();

test("everything is visible by default", () => {
  assert.equal(isVisible({ mode: "WALK", minutes: 10 }, none, none), true);
});

test("unchecking a duration hides it for every mode, and only it", () => {
  const hiddenTimes = toggle(none, 30, false);
  assert.equal(isVisible({ mode: "WALK", minutes: 30 }, none, hiddenTimes), false);
  assert.equal(isVisible({ mode: "DRIVE", minutes: 30 }, none, hiddenTimes), false);
  assert.equal(isVisible({ mode: "WALK", minutes: 10 }, none, hiddenTimes), true);
});

test("mode and duration filters combine", () => {
  const hiddenModes = toggle(none, "DRIVE", false);
  const hiddenTimes = toggle(none, 10, false);
  assert.equal(isVisible({ mode: "DRIVE", minutes: 20 }, hiddenModes, hiddenTimes), false);
  assert.equal(isVisible({ mode: "WALK", minutes: 10 }, hiddenModes, hiddenTimes), false);
  assert.equal(isVisible({ mode: "WALK", minutes: 20 }, hiddenModes, hiddenTimes), true);
});

test("re-checking restores, and toggle never mutates its input", () => {
  const hidden = toggle(none, 20, false);
  const shown = toggle(hidden, 20, true);
  assert.equal(hidden.has(20), true);
  assert.equal(shown.has(20), false);
  assert.equal(none.size, 0);
});
