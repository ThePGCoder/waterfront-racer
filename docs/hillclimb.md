# Alexandra Road Hillclimb — experimental scene

The new route is `/hillclimb`. It is intentionally separate from the existing Waterfront Racer circuit on `/`.

## Current status
- Three.js 3D ground terrain generated using the existing `loadTerrain()` Mapbox DEM / AWS fallback.
- Provisional road ribbon, terrain preview trees, car, chase camera, time, progress and restart.
- Developer toggles for forest, wireframe and provisional markers.
- **Not complete:** course centreline, timing gates, historical aerial texture and vegetation are not yet surveyed/calibrated.
- Guide-line driving is **not** the existing circuit's car physics. It does not simulate steering off the road.

## Historical image inputs (Retrolens / LINZ)
Uploaded in conversation, not yet committed as repository assets:
- `High.webp`: survey SN C8988 E/12, frame 076.
- `High (2).webp`: SN C8988 E/10, frame 078.
- `High (1).webp`: SN C8988 E/8, frame 080.
- `High (3).webp`: SN C8988 C/13, frame 036.

Retrolens frames have film borders and likely lens distortions. They must be cropped, matched using common features, and warped to known geospatial ground control points before combining. **Do not simply assign latitude/longitude extents to the raw photographs.**

## Course verification
A road-closure notice says Alexandra Road between Constable Street and Lookout Road was closed for a hillclimb event. The closure boundaries are **not** verified race timing lines.
`INITIAL_WAYPOINTS` in `hillclimb.js` are an approximate visual guide ONLY. Replace with a surveyed centreline from historical images / OSM road geometry, checking that the road historically existed in the selected year.

## Next work
1. Match at least 4–8 well-spaced control points per photo to projected NZTM coordinates and estimate image homographies; reject outliers.
2. Mosaic rectified photographs to a 2048–4096px ground texture, export matching alpha mask and put it under `static/hillclimb/`.
3. Sample terrain heights for each road and vegetation location from the existing terrain engine.
4. Trace the actual 1980s road centreline and produce roadside foliage masks from imagery. Replace random preview trees with deterministic mask-driven instancing.
5. Determine timing lines from Wellington Car Club regulations, before replacing the placeholder timing gate labels.
6. Add off-road collision/handling and time-trial leaderboard once the centreline is verified.

Build: `npm install && npm run build` from the repo root. Local preview: `npm run dev` then visit `/hillclimb`.

LINZ / Retrolens scans supplied by user are marked CC BY 3.0. Preserve attribution and source citations in production.
