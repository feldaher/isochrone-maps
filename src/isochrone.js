// The contract with the Google Maps Isochrones API, in one place.
// Pure functions only: no DOM, no map. The UI (app.js) calls these.
// Docs: https://developers.google.com/maps/documentation/isochrones/create-isochrone

export const ENDPOINT = "https://isochrones.googleapis.com/v1/isochrones:generate";

/** Upper bound on API calls per "Draw" click: each call is billed. */
export const MAX_REQUESTS = 12;
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 120;

/** Travel modes. Colours follow the Academia Classy chart order. */
export const MODES = [
  { id: "DRIVE", label: "Drive", color: "#df7a5e", motorised: true },
  { id: "WALK", label: "Walk", color: "#621043", motorised: false },
  { id: "BICYCLE", label: "Bicycle", color: "#967b5a", motorised: false },
  { id: "TWO_WHEELER", label: "Two-wheeler", color: "#2563eb", motorised: true },
];
const MODE_BY_ID = Object.fromEntries(MODES.map((m) => [m.id, m]));

export const DIRECTIONS = ["FROM", "TO"];

/**
 * @typedef {{lat:number, lng:number}} LatLng
 * @typedef {{origin:LatLng, minutes:number, mode:string, direction?:string}} IsochroneQuery
 */

/** Build the JSON body for one isochrone request. */
export function buildRequestBody({ origin, minutes, mode, direction = "FROM" }) {
  if (!origin || !(Math.abs(origin.lat) <= 90) || !(Math.abs(origin.lng) <= 180)) {
    throw new Error("Invalid origin: expected {lat, lng} within range.");
  }
  if (!Number.isFinite(minutes) || minutes < MIN_MINUTES || minutes > MAX_MINUTES) {
    throw new Error(`Invalid minutes: must be ${MIN_MINUTES}–${MAX_MINUTES}.`);
  }
  const m = MODE_BY_ID[mode];
  if (!m) throw new Error(`Unknown travel mode: ${mode}`);
  if (!DIRECTIONS.includes(direction)) throw new Error(`Unknown direction: ${direction}`);

  const body = {
    location: { latitude: origin.lat, longitude: origin.lng },
    travelDuration: `${Math.round(minutes * 60)}s`,
    travelMode: mode,
    travelDirection: direction,
    enableSmoothing: true,
  };
  if (m.motorised) body.routingPreference = "TRAFFIC_UNAWARE";
  return body;
}

/** fetch() options for one request. The key goes in a header, not the URL. */
export function buildFetchInit(query, apiKey) {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "isochrone.geoJson",
    },
    body: JSON.stringify(buildRequestBody(query)),
  };
}

/** "30, 10, 20" -> [10, 20, 30]; drops junk, duplicates and out-of-range values. */
export function parseMinutes(text) {
  const vals = String(text)
    .split(/[\s,;]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= MIN_MINUTES && n <= MAX_MINUTES)
    .map((n) => Math.round(n));
  return [...new Set(vals)].sort((a, b) => a - b);
}

/** Normalise the response's isochrone.geoJson (geometry, Feature, collection or string). */
export function toFeatureCollection(response) {
  let geo = response?.isochrone?.geoJson;
  if (geo == null) throw new Error("The API returned no isochrone for this location.");
  if (typeof geo === "string") geo = JSON.parse(geo);
  if (geo.type === "FeatureCollection") return geo;
  if (geo.type === "Feature") return { type: "FeatureCollection", features: [geo] };
  return { type: "FeatureCollection", features: [{ type: "Feature", geometry: geo, properties: {} }] };
}

/**
 * Every (mode, minutes) pair to request, largest time first so that
 * smaller bands are drawn last, on top.
 */
export function planRequests({ origin, modes, minutes, direction = "FROM" }) {
  const n = modes.length * minutes.length;
  if (n === 0) throw new Error("Pick at least one travel mode and one time.");
  if (n > MAX_REQUESTS) {
    throw new Error(`That is ${n} requests; the limit is ${MAX_REQUESTS} per draw. Use fewer modes or times.`);
  }
  const plan = [];
  for (const t of [...minutes].sort((a, b) => b - a)) {
    for (const mode of modes) plan.push({ origin, minutes: t, mode, direction });
  }
  return plan;
}

/** Call the API for one query and return a FeatureCollection. */
export async function fetchIsochrone(query, apiKey, fetchImpl = fetch) {
  const res = await fetchImpl(ENDPOINT, buildFetchInit(query, apiKey));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`${MODE_BY_ID[query.mode].label}, ${query.minutes} min: ${msg}`);
  }
  return toFeatureCollection(data);
}
