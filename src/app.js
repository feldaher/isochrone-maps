// UI: map, location picking, controls, rendering. API shapes live in isochrone.js.
import { MODES, parseMinutes, planRequests, fetchIsochrone } from "./isochrone.js";

const KEY_STORAGE = "isochrone-maps.apiKey";
const DEFAULT_CENTER = { lat: 48.8566, lng: 2.3522 }; // Paris, until the user picks a place
const $ = (id) => document.getElementById(id);

const state = { map: null, marker: null, geocoder: null, origin: null, layers: [] };

// ── API key ──────────────────────────────────────────────
function configuredKey() {
  return window.ISOCHRONE_CONFIG?.apiKey || localStorage.getItem(KEY_STORAGE) || "";
}
function askForKey() {
  return new Promise((resolve) => {
    const dlg = $("key-dialog");
    $("key-input").value = localStorage.getItem(KEY_STORAGE) || "";
    $("key-form").onsubmit = () => {
      const k = $("key-input").value.trim();
      if (k) localStorage.setItem(KEY_STORAGE, k);
      resolve(k);
    };
    dlg.showModal();
  });
}

// Google's documented inline bootstrap loader, parameterised by key.
function loadMapsApi(key) {
  ((g) => { var h, a, k, p = "The Google Maps JavaScript API", c = "google", l = "importLibrary", q = "__ib__", m = document, b = window; b = b[c] || (b[c] = {}); var d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams(), u = () => h || (h = new Promise(async (f, n) => { await (a = m.createElement("script")); e.set("libraries", [...r] + ""); for (k in g) e.set(k.replace(/[A-Z]/g, (t) => "_" + t[0].toLowerCase()), g[k]); e.set("callback", c + ".maps." + q); a.src = `https://maps.${c}apis.com/maps/api/js?` + e; d[q] = f; a.onerror = () => h = n(Error(p + " could not load.")); a.nonce = m.querySelector("script[nonce]")?.nonce || ""; m.head.append(a); })); d[l] ? console.warn(p + " only loads once. Ignoring:", g) : d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)); })({ key, v: "weekly" });
}

// ── Status ───────────────────────────────────────────────
function setStatus(msg, isError = false) {
  const el = $("status");
  el.textContent = msg;
  el.classList.toggle("error", isError);
}

// ── Location ─────────────────────────────────────────────
function setOrigin(latLng, { pan = true } = {}) {
  state.origin = { lat: latLng.lat, lng: latLng.lng };
  state.marker.position = state.origin;
  if (pan) state.map.panTo(state.origin);
  $("coords").textContent = `${state.origin.lat.toFixed(5)}, ${state.origin.lng.toFixed(5)}`;
  $("draw").disabled = false;
}

async function searchPlace(query) {
  if (!query.trim()) return;
  setStatus("Searching…");
  try {
    const { results } = await state.geocoder.geocode({ address: query });
    if (!results.length) return setStatus("No match for that search.", true);
    const loc = results[0].geometry.location;
    setOrigin({ lat: loc.lat(), lng: loc.lng() });
    state.map.setZoom(12);
    setStatus(results[0].formatted_address);
  } catch (e) {
    setStatus(`Search failed: ${e.message || e}`, true);
  }
}

function locateMe() {
  if (!navigator.geolocation) return setStatus("This browser cannot share its location.", true);
  setStatus("Finding your location…");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setOrigin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      state.map.setZoom(13);
      setStatus("Location set.");
    },
    (err) => setStatus(`Could not get your location: ${err.message}`, true),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// ── Controls ─────────────────────────────────────────────
function renderModeChips() {
  const box = $("modes");
  for (const m of MODES) {
    const label = document.createElement("label");
    label.className = "chip";
    label.innerHTML = `<input type="checkbox" value="${m.id}" ${m.id === "DRIVE" || m.id === "WALK" ? "checked" : ""}/>
      <span class="swatch" style="background:${m.color}"></span>${m.label}`;
    box.append(label);
  }
}
const selectedModes = () => [...document.querySelectorAll("#modes input:checked")].map((i) => i.value);
const selectedDirection = () => document.querySelector('input[name="direction"]:checked').value;

// ── Drawing ──────────────────────────────────────────────
function clearLayers() {
  for (const layer of state.layers) layer.setMap(null);
  state.layers = [];
}

function addLayer(fc, { mode, minutes }, maxMinutes) {
  const color = MODES.find((m) => m.id === mode).color;
  const layer = new google.maps.Data({ map: state.map });
  layer.addGeoJson(fc);
  // Shorter times are drawn on top with a slightly stronger fill.
  const weight = 1 - minutes / (maxMinutes * 1.6);
  layer.setStyle({
    fillColor: color, fillOpacity: 0.08 + 0.14 * weight,
    strokeColor: color, strokeOpacity: 0.9, strokeWeight: 2, clickable: false,
  });
  layer.mode = mode;
  state.layers.push(layer);
  return layer;
}

function fitToLayers() {
  const bounds = new google.maps.LatLngBounds();
  for (const layer of state.layers) {
    layer.forEach((f) => f.getGeometry().forEachLatLng((ll) => bounds.extend(ll)));
  }
  if (!bounds.isEmpty()) state.map.fitBounds(bounds, 40);
}

function renderLegend(drawn) {
  const el = $("legend");
  const byMode = new Map();
  for (const q of drawn) byMode.set(q.mode, [...(byMode.get(q.mode) || []), q.minutes]);
  el.innerHTML = `<p class="label">Legend</p>`;
  for (const [mode, times] of byMode) {
    const m = MODES.find((x) => x.id === mode);
    const row = document.createElement("label");
    row.className = "legend-row";
    row.innerHTML = `<input type="checkbox" checked aria-label="Show ${m.label}"/>
      <span class="swatch" style="background:${m.color}"></span>${m.label}
      <span class="times">${times.sort((a, b) => a - b).join(" / ")} min</span>`;
    row.querySelector("input").onchange = (e) =>
      state.layers.filter((l) => l.mode === mode).forEach((l) => l.setMap(e.target.checked ? state.map : null));
    el.append(row);
  }
  el.hidden = drawn.length === 0;
}

async function draw() {
  const minutes = parseMinutes($("minutes").value);
  let plan;
  try {
    plan = planRequests({ origin: state.origin, modes: selectedModes(), minutes, direction: selectedDirection() });
  } catch (e) {
    return setStatus(e.message, true);
  }
  const btn = $("draw");
  btn.disabled = true;
  setStatus(`Requesting ${plan.length} isochrone${plan.length > 1 ? "s" : ""}…`);
  clearLayers();

  const results = await Promise.allSettled(plan.map((q) => fetchIsochrone(q, state.apiKey)));
  const maxMinutes = Math.max(...minutes);
  const drawn = [], errors = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") { addLayer(r.value, plan[i], maxMinutes); drawn.push(plan[i]); }
    else errors.push(r.reason?.message || String(r.reason));
  });
  renderLegend(drawn);
  fitToLayers();
  btn.disabled = false;

  if (errors.length) {
    const hint = errors.some((m) => /Failed to fetch|NetworkError/i.test(m))
      ? " (Network/CORS error: check that the Isochrones API is enabled for this key and the key allows this website.)" : "";
    setStatus(`${drawn.length} drawn, ${errors.length} failed. ${errors[0]}${hint}`, true);
  } else {
    setStatus(`Drew ${drawn.length} isochrone${drawn.length > 1 ? "s" : ""}.`);
  }
}

// Called by the Maps API when the key is rejected (wrong key, API not enabled, referrer not allowed).
window.gm_authFailure = () =>
  setStatus("Google rejected the API key. Check that it is valid, that the Maps JavaScript API is enabled, and that this website is an allowed referrer.", true);

// ── Boot ─────────────────────────────────────────────────
async function init() {
  renderModeChips();
  $("change-key").onclick = async () => { await askForKey(); location.reload(); };

  state.apiKey = configuredKey() || (await askForKey());
  if (!state.apiKey) return setStatus("An API key is needed to load the map.", true);
  loadMapsApi(state.apiKey);

  try {
    const [{ Map }, { AdvancedMarkerElement }, { Geocoder }] = await Promise.all([
      google.maps.importLibrary("maps"),
      google.maps.importLibrary("marker"),
      google.maps.importLibrary("geocoding"),
    ]);
    state.map = new Map($("map"), {
      center: DEFAULT_CENTER, zoom: 11, mapId: "DEMO_MAP_ID",
      streetViewControl: false, mapTypeControl: false, clickableIcons: false,
    });
    state.geocoder = new Geocoder();
    state.marker = new AdvancedMarkerElement({ map: state.map, gmpDraggable: true, title: "Origin (drag to move)" });
    state.marker.addListener("dragend", () => {
      const p = state.marker.position;
      setOrigin({ lat: typeof p.lat === "function" ? p.lat() : p.lat, lng: typeof p.lng === "function" ? p.lng() : p.lng }, { pan: false });
    });
    state.map.addListener("click", (e) => setOrigin({ lat: e.latLng.lat(), lng: e.latLng.lng() }, { pan: false }));
  } catch (e) {
    return setStatus(`Map failed to load: ${e.message || e}`, true);
  }

  $("search-form").onsubmit = (e) => { e.preventDefault(); searchPlace($("search").value); };
  $("locate").onclick = locateMe;
  $("draw").onclick = draw;
  setStatus("Set a location to begin.");
}

init();
