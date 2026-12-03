// Contract tests for src/isochrone.js — the only module that knows the
// Isochrones API's request and response shapes. Run: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MODES,
  ENDPOINT,
  buildRequestBody,
  buildFetchInit,
  parseMinutes,
  toFeatureCollection,
  planRequests,
  MAX_REQUESTS,
} from "../src/isochrone.js";

const origin = { lat: 47.6062, lng: -122.3321 };

test("endpoint is the v1 generate method", () => {
  assert.equal(ENDPOINT, "https://isochrones.googleapis.com/v1/isochrones:generate");
});

test("every mode has an API enum, a label and a colour", () => {
  for (const m of MODES) {
    assert.match(m.id, /^[A-Z_]+$/);
    assert.ok(m.label && m.color);
  }
  assert.deepEqual(MODES.map((m) => m.id), ["DRIVE", "WALK", "BICYCLE", "TWO_WHEELER"]);
});

test("request body: location, duration in seconds, mode, direction, smoothing", () => {
  const body = buildRequestBody({ origin, minutes: 15, mode: "WALK", direction: "FROM" });
  assert.deepEqual(body, {
    location: { latitude: 47.6062, longitude: -122.3321 },
    travelDuration: "900s",
    travelMode: "WALK",
    travelDirection: "FROM",
    enableSmoothing: true,
  });
});

test("routingPreference is sent only for motorised modes", () => {
  const drive = buildRequestBody({ origin, minutes: 5, mode: "DRIVE", direction: "FROM" });
  assert.equal(drive.routingPreference, "TRAFFIC_UNAWARE");
  const bike = buildRequestBody({ origin, minutes: 5, mode: "BICYCLE", direction: "FROM" });
  assert.equal("routingPreference" in bike, false);
});

test("request body rejects bad input", () => {
  assert.throws(() => buildRequestBody({ origin, minutes: 0, mode: "DRIVE" }), /minutes/);
  assert.throws(() => buildRequestBody({ origin, minutes: 10, mode: "TELEPORT" }), /mode/);
  assert.throws(() => buildRequestBody({ origin: { lat: 99, lng: 0 }, minutes: 10, mode: "DRIVE" }), /origin/);
});

test("fetch init sends the key and field mask as headers, never in the URL", () => {
  const init = buildFetchInit({ origin, minutes: 10, mode: "DRIVE", direction: "FROM" }, "KEY123");
  assert.equal(init.method, "POST");
  assert.equal(init.headers["X-Goog-Api-Key"], "KEY123");
  assert.equal(init.headers["X-Goog-FieldMask"], "isochrone.geoJson");
  assert.equal(init.headers["Content-Type"], "application/json");
  assert.equal(JSON.parse(init.body).travelDuration, "600s");
});

test("parseMinutes: sorted, deduplicated, bounded, ignores junk", () => {
  assert.deepEqual(parseMinutes("30, 10 ,20, 10, abc, -5"), [10, 20, 30]);
  assert.deepEqual(parseMinutes(""), []);
  assert.deepEqual(parseMinutes("0, 500"), []); // outside 1..120
});

test("toFeatureCollection accepts every GeoJSON form the API might return", () => {
  const poly = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const feature = { type: "Feature", geometry: poly, properties: {} };
  const fc = { type: "FeatureCollection", features: [feature] };
  for (const geo of [poly, feature, fc, JSON.stringify(fc)]) {
    const out = toFeatureCollection({ isochrone: { geoJson: geo } });
    assert.equal(out.type, "FeatureCollection");
    assert.equal(out.features.length, 1);
    assert.deepEqual(out.features[0].geometry, poly);
  }
});

test("toFeatureCollection handles the live API shape: a bare MultiPolygon (observed 2026-12-03)", () => {
  const multi = { type: "MultiPolygon", coordinates: [[[[2.351, 48.856], [2.352, 48.855], [2.353, 48.856], [2.351, 48.856]]]] };
  const out = toFeatureCollection({ isochrone: { geoJson: multi } });
  assert.equal(out.features.length, 1);
  assert.equal(out.features[0].geometry.type, "MultiPolygon");
});

test("toFeatureCollection fails loudly on an empty response", () => {
  assert.throws(() => toFeatureCollection({}), /no isochrone/i);
});

test("planRequests: one request per mode x time, largest first so small bands draw on top", () => {
  const plan = planRequests({ origin, modes: ["DRIVE", "WALK"], minutes: [10, 20], direction: "FROM" });
  assert.equal(plan.length, 4);
  assert.deepEqual(plan.map((p) => `${p.mode}:${p.minutes}`), ["DRIVE:20", "WALK:20", "DRIVE:10", "WALK:10"]);
});

test("planRequests caps the number of billable calls", () => {
  assert.throws(
    () => planRequests({ origin, modes: ["DRIVE", "WALK", "BICYCLE", "TWO_WHEELER"], minutes: [5, 10, 15, 20], direction: "FROM" }),
    new RegExp(`${MAX_REQUESTS}`)
  );
});
