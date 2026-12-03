// Which drawn bands are shown. Pure: the UI keeps two sets of hidden keys.

/** A band is shown only if neither its mode nor its duration has been unchecked. */
export function isVisible({ mode, minutes }, hiddenModes, hiddenTimes) {
  return !hiddenModes.has(mode) && !hiddenTimes.has(minutes);
}

/** Check a key in or out of a hidden set; returns a new set. */
export function toggle(hidden, key, shown) {
  const next = new Set(hidden);
  if (shown) next.delete(key);
  else next.add(key);
  return next;
}
