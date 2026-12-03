# Isochrone Maps

A small static web app that draws **isochrones**: the area you can reach from (or to) a place within a set travel time. You can draw several travel modes at once and compare them.

**Live:** https://feldaher.github.io/isochrone-maps/

- Set a location by searching an address, using your current location, clicking the map, or dragging the pin.
- Pick one or more modes: Drive, Walk, Bicycle, Two-wheeler.
- Enter one or more times in minutes (for example `10, 20, 30`) and choose "from" or "to" the place.
- The legend toggles each mode on and off.

It uses the [Google Maps Isochrones API](https://developers.google.com/maps/documentation/isochrones/create-isochrone) and the Maps JavaScript API.

## Architecture

There is no build step and no backend. GitHub Pages serves the files as they are.

| File | Role |
|---|---|
| `src/isochrone.js` | **The API contract.** Pure functions that build requests, parse responses and plan which calls to make. It has no DOM and no map. |
| `test/isochrone.test.mjs` | Executable tests of that contract (`npm test`, Node 20+). |
| `src/app.js` | The UI: map, location picking, controls, drawing and legend. |
| `styles/tokens.css` | Academia Classy design tokens, copied verbatim. |
| `styles/app.css` | Layout and components built on those tokens. |
| `.github/workflows/pages.yml` | Runs the tests, writes `config.js` from a secret, and deploys to Pages. |

Each mode × time pair is one API call, and each call is billed. One draw is capped at 12 calls (`MAX_REQUESTS`).

## API key

A browser app cannot hide its key: anyone can read it from the page. Protect it with restrictions instead.

1. In [Google Cloud Console](https://console.cloud.google.com/), enable the **Isochrones API**, the **Maps JavaScript API** and the **Geocoding API**.
2. Create an API key and restrict it:
   - **Application restriction:** Websites, with `https://feldaher.github.io/*` (add `http://localhost:8000/*` for local testing).
   - **API restriction:** only the three APIs above.
   - Set a **quota or budget alert** on the project.
3. In this repo, go to **Settings → Secrets and variables → Actions**, add a secret named `GOOGLE_MAPS_API_KEY`, and re-run the deploy workflow.

If the secret is missing, the site still deploys. Visitors are then asked to paste their own key, which is stored only in their browser.

## Run locally

```bash
cp config.example.js config.js   # then paste your key into config.js (git-ignored)
npm start                        # serves http://localhost:8000
npm test                         # contract tests
```
