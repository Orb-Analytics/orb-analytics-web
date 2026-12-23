# MOT Overlay

Draws FDOT temporary traffic control layouts to scale on satellite imagery, checks them against driveways, side streets, median openings and crosswalks, and exports a PDF plan, KML and an equipment takeoff CSV. It runs entirely in the browser.

This app is separate from the Orb Analytics site in the parent folder and is excluded from that site's deploys.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build
```

It opens on a sample: W Hillsborough Ave westbound approaching N Rome Ave, Tampa (45 mph, six-lane divided, outside lane closed, Index 102-613). The sample's road data ships with the app. Edits save in the browser; **Load Tampa sample** resets them.

## Rules

Rules come from the FDOT Standard Plans FY 2026-27, 102-600 series, and the MUTCD 11th Edition where the index is silent. Every number carries a link to its sheet and table.

| Closure | Reference |
|---|---|
| Two-lane flagging | Index 102-603 |
| Outside or inside lane, multilane | Index 102-613 Sheet 1 |
| Inside lane with lane shift | Index 102-613 Sheet 4 |
| Full closure with detour | Index 102-600 spacing, MUTCD TA-8 |
| Conflicts at intersections | Index 102-615 |

There is no Index 102-616 in FY 2026-27, and 102-615 covers intersection work rather than lane shifts. FDOT has no dimensioned layout for a detoured full closure, so that option needs a project-specific approved plan.

To update for a new fiscal year, start with `src/lib/fdot/tables.ts` and `tests/tables.test.ts`.

## How it fits together

- `src/lib/fdot/`: tables, citations and the rules engine. Works in feet along the road; knows nothing about maps.
- `src/lib/road/`: road geometry from Overpass, a street-tile backup, and FDOT's Roadway Characteristics Inventory for speed, lanes, median and shoulders.
- `src/lib/overlay.ts`: turns a layout into map features along the road's real curve. The map, PDF, KML and takeoff all read this one result, so counts match what is drawn.
- `src/lib/conflicts.ts`, `detour.ts`, `sidestreets.ts`: site checks.
- `src/lib/export/`: PDF, KML and CSV.

`npx tsx scripts/build-sample.ts` rebuilds the sample's road data.

## Limits

- It is a planning aid, not a signed plan. Verify the layout in the field.
- OpenStreetMap misses many driveways. Add missing ones on the Conflicts tab.
- Side-street sign spacing assumes 35 mph on the side street.
- Detours follow the street network but do not check truck limits, bridge ratings or turn restrictions.
- Motorist Awareness System equipment is not drawn or counted.
- The Overpass servers are public and often busy. After 15 seconds the app falls back to street tiles, which lack signals and may lack lane counts, and says so.
- Imagery is Esri World Imagery or USGS. Google tiles need a licensed key and are not included.
