// Colour for isochrone bands. Each travel mode keeps its own hue (identity);
// within a mode, travel time is ordinal, so it gets a one-hue ramp:
// shortest time = darkest, longest = lightest, evenly spaced in OKLCH lightness.
// Pure functions: no DOM.

const L_DARK = 0.36;  // shortest time
const L_LIGHT = 0.84; // longest time

// ── sRGB <-> OKLab (Björn Ottosson) ──────────────────────
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToOklch(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), h: Math.atan2(B, A) };
}

function oklchToLinearRgb({ L, C, h }) {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** OKLCH -> hex, reducing chroma (same hue and lightness) until it fits in sRGB. */
export function oklchToHex({ L, C, h }) {
  let c = C, rgb = oklchToLinearRgb({ L, C: c, h });
  while (rgb.some((v) => v < -1e-4 || v > 1 + 1e-4) && c > 0) {
    c = Math.max(0, c - 0.005);
    rgb = oklchToLinearRgb({ L, C: c, h });
  }
  return "#" + rgb
    .map((v) => Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, "0"))
    .join("");
}

/**
 * n colours for one mode, index 0 = shortest time (darkest).
 * Chroma follows the base colour, with a floor so low-chroma hues stay visibly coloured.
 */
export function bandRamp(baseHex, n) {
  if (n < 1) return [];
  const { C, h } = hexToOklch(baseHex);
  const chroma = Math.max(C, 0.09);
  return Array.from({ length: n }, (_, i) => {
    const L = n === 1 ? (L_DARK + L_LIGHT) / 2 : L_DARK + ((L_LIGHT - L_DARK) * i) / (n - 1);
    return oklchToHex({ L, C: chroma, h });
  });
}

/** Colour for one band: its time's position among all times drawn. */
export function bandColor(baseHex, minutes, allMinutes) {
  const sorted = [...new Set(allMinutes)].sort((a, b) => a - b);
  const i = sorted.indexOf(minutes);
  if (i < 0) throw new Error(`${minutes} is not among the drawn times`);
  return bandRamp(baseHex, sorted.length)[i];
}
