# Historic waterfront scenery pass

The landmark models are original Three.js meshes and procedural materials, not imported Assetto Corsa/rFactor assets. The existing 1993 and 1988 aerials supply geographic reference; use of historical references does not imply a survey-grade reconstruction.

## Added or upgraded
- Harbour Board Bond Store/head office (stone, mansard roof and dormers)
- Shed 7 (brick, contrasting masonry and roof turret)
- Sheds 11 and 13 (loading doors, brick arches, gable roofs and ridge skylights)
- Shed 5 and Shed 22 (warehouse architecture)
- AMP Building (classical stone facade and tall arched entrance)
- Wellington Railway Station (station massing and portico)
- NZ Post House (1971 concrete podium and tower)
- Shed 21 (brick port warehouse and corner tower)
- Hotel Waterloo and Wellington Free Ambulance (art-deco facade treatments)
- Odlins Building (brick warehouse)
- Town Hall (classical architecture), Michael Fowler Centre (added entrance detailing)
- Overseas Passenger Terminal (horizontal glazing and slab roof)
- Cast-iron wharf gates and jib cranes (period-inspired port equipment)

## Placement and limitations
Existing traced buildings retain their aerial footprints, with the same road clearance logic. The previously anonymous Cable Street warehouse group is replaced by three named buildings aligned approximately to the aerial roof outlines. The northern station, Post House, Hotel Waterloo, Shed 21 and AMP Building use approximate aerial/geographic control points. Some facade features and dimensions are stylized. Distant landmarks are kept in the scene even when outside the previous 130 m scenery cutoff. Gate/crane placement is screened for land, road clearance and occupied footprints. Their exact historical positions are not asserted for every race year.

Architectural references: Heritage New Zealand Pouhere Taonga heritage entries for the Harbour Board buildings, the Wellington Railway Station, the former Free Ambulance building and the historic wharf gates; Wellington's 1988/1993 aerial photographs already present under `static/aerial`.

Materials are deterministic procedural tiles (brick, stone, roof, wood and glass); geometry is batched by material for economical rendering. No changes to track layout, car dynamics, traction settings or race rules.

## Race-day crowd, fencing and pit lane research
- A contemporary December 1992 event listing identifies separate purple grandstand admission and a gold grandstand on the pit straight, as well as child tickets and a paddock/pit walkabout pass: https://groups.google.com/g/rec.travel/c/KP2yxqcUaYM . It does not supply the grandstand survey plan. Temporary modular grandstands are fitted to available open land along the pit straight, rather than intersecting traced buildings or the newer park.
- Richard Craill's retrospective survey of the 1996 layout describes the pits continuing straight from the Hunter Street final complex along the other carriageway, separated by the Jervois Quay median: https://www.theracetorque.com/2024/05/28-years-later-revisiting-the-wellington-street-circuit/ . The revised playable layout preserves its existing centreline; the free parallel carriageway is used for the pits. Older original/Grand Prix game layouts occupy both carriageways, so their bays use the clear city-side verge. These are gameplay approximations, not exact surveyed pit locations.
- Martin Smith's 1985 photographs and the contemporary recollections published by Driven document concrete blocks, tyres and shipping containers, and pit crews changing tyres: https://www.drivencarguide.co.nz/news/the-1985-wellington-500-35-years-on/ . The Masterton Motorplex history also documents reuse of the original temporary concrete barriers: https://www.mastertonmotorplex.co.nz/track-history/ . Images (including Te Ara's 1988 photo: https://teara.govt.nz/en/photograph/39935/nissan-mobil-500-wellington-street-race-1988) inform an approximate mix of concrete, metal guardrails and localized mesh rather than uniform modern catch fencing. The exact sections fitted with mesh are not established.
- Six service bays, staged fuel/tyres/repair, choice of service, 60 km/h in-game limiter, crew animation and AI stop timing are designed for playable compressed races; the limiter is a game rule rather than a claim about the original event regulations.

## Interactive 1993 building survey

Open `/survey` (also linked as **1993 map** in the race menu). The same
1993 aerial and geodata calibration used by the game is displayed north-up,
with a fixed 50 m grid: A01 begins at world x=-600, z=-1200; letters advance
east, rows advance south. The original-resolution aerial coordinates are
reported even though the served JPEG is downsampled. The 1988 companion
can be enabled for Chaffers and Clyde Quay where the 1993 frame ends.

Existing active 1993 building footprints are labelled B001–B074. Their
source keys refer to the game building catalogue. Click a footprint to
inspect or correct it, or trace a new building (ground footprint preferred,
visible roof if obscured), or drop a pin when only a location is known.
Record name, height if known, and research notes. Save references as drafts.
Export the JSON (or copy it) for review and use in subsequent modelling
commits. Import merges saved corrections by source key or new reference ID.

The survey intentionally has no write path to the racing scene and no server
storage. It is a reviewable draft, saved on this browser until exported.
Coordinates are exact in the game's coordinate system, not surveyed property
locations; the historical photo calibration has a median fit error of about
1.7 m along Jervois/Customhouse Quay, and roofs can be displaced by oblique
photography. Verify visible roof traces against period evidence before
replacing a model's base. The extension is from 1988, not 1993 evidence.

## Historical circuit comparison

The survey now defaults to all race years, and allows selection of each
event year (1985–1994 and 1996). The four coloured reference hypotheses are
deliberately separate from the current game physics and track geometry.
Use **Compare game lines** to display the actual three sampled game
centrelines (white dashed), and **Prefer 1988 photo** to put the earlier
registered Chaffers photo above the 1993 photo within its known coverage.
**Copy map reference** records the clicked grid and world coordinates for
review. Shared stretches use multicolour dashes; isolate a year to inspect
one line.

The older track was extended towards Herd Street in 1987, and the Cable
Street approach was modified by 1991; 1993 changes were driven by waterfront
development. The November 1996 course specifically crossed the Jervois Quay
median on the approach to Cable Street and near Hunter Street, ran along the
waterfront by Te Papa, and included the Union bends by Shed 22. References:
- Wellington City Archives: https://archivesonline.wcc.govt.nz/nodes/view/937854
- Layout chronology: https://en.wikipedia.org/wiki/Wellington_500#Layout
- 1996 retrospective with route, photos and aerial overlay: https://www.theracetorque.com/2024/05/28-years-later-revisiting-the-wellington-street-circuit/
- Public-domain amateur circuit schematics: https://commons.wikimedia.org/wiki/File:NZL_Wellington_1985.jpg (the filename says 1985, but the depicted Herd Street extension is inconsistent with the early-layout chronology; do not use it as exact 1985 evidence) and https://commons.wikimedia.org/wiki/File:NZL_Wellington_1996.png.

Manual traces shift the line towards visible carriageways and the wharf
access corridor, including the Union bends, and use a separate 1996
hypothesis. The earlier gate turn, racing hairpin positions, race-specific
temporary chicanes and the changes by 1991 and in 1994 cannot be precisely
located from these references alone. The aerial photographs also predate
some demolition and new roads, so some routes may appear over older
building sites; no exact race-day widths or official lap lengths are
claimed. The map lengths are computed approximate polyline lengths,
not historical measurements. The circa-1987–92 and 1993–94 groups share
provisional geometry until better documentation is available. The 1996
hairpin is estimated near the contemporary northern wharf sheds. The grid
and all building draft IDs remain unchanged. Land-mask checks sample
every proposed route at intervals no greater than 2 m. Actual races and
AI, scenery and barrier placement are not changed by this survey pass.

## Queens Wharf and Chaffers seam correction
The 1996 Events Centre, Retail Centre and Shed 6 are placed from OSM building centres (ways 38138828, 38139157, 38138812) using the existing aerial georeference. The 1995 centres have shed-inspired gabled roofs and lower wings rather than the previous oversized barrel roof. Approximate dimensions and original facade details are not a verified 1996 architectural survey; Shed 6 is added to the 1996 scene only in this pass to preserve the earlier traced catalogue. The three plaza sails are based on the Wellington City Council maritime heritage trail. See https://www.wellingtonnz.com/venues-wellington/our-venues/tsb-arena and https://mapcarta.com/W38138828 and https://mapcarta.com/W38139157 and https://mapcarta.com/W38138812. Historic aerial textures remain unchanged. The Chaffers reclaimed area uses a shared flat ground datum with a smooth transition into surrounding terrain. Photo meshes no longer drop rejected vertices to -8m, and the underlying dry terrain remains continuous across the 1988/1993 seam. The playable route geometry is unchanged.

The full current OSM outlines were fetched and transformed to world coordinates: oriented bounding extents approximately 119 × 65 m (Events Centre), 89 × 56 m (Retail Centre), and 103 × 23 m (Shed 6). The model uses smaller core rectangles of 105 × 54, 83 × 50, and 98 × 19 m to avoid including later appendages or overlapping neighbouring sheds. Current mapping is not evidence of the exact 1996 perimeter. OpenStreetMap data © OpenStreetMap contributors (ODbL), https://www.openstreetmap.org/copyright.

## Street-aligned survey index

The 1993 survey now opens with named streets and 29 street/wharf reference
blocks instead of the square-metre grid and overlapping race route layers.
Use **Jump to street / block**, search a street/building/block code, or click
a block to see its buildings. Building IDs and individual outlines remain
unchanged. The 50 m grid and circuit comparison are still optional layers.
Building exports keep the original v1 coordinates/grid and add computed
hyphenated block IDs (e.g. W-03, distinct from old grid W03), names and nearest named street. Older saved drafts still import.

The street and block polygons are independent annotations on the calibrated
game photo: cross-street and quay traces, visible wharf edges and open-yard
divisions. They are not legal cadastral boundaries, official road reserve
widths or changes to the simulator geometry. The more uncertain side
streets and the earlier Chaffers/Clyde Quay reference traces are dashed.
For the eastern docks, the separate 1988 aerial is explicitly identified;
it must not be interpreted as establishing the 1993 street pattern. Some
streets are only traced within the area of interest. The actual ground
footprint of a tall building may differ from its displaced roof photograph.

Historical references used to identify names and relationships:
- WCC survey branch 1989–1992 aerial transparencies, scale 1:500:
  https://archivesonline.wcc.govt.nz/nodes/view/1951
- January 1992 sheet 36.55: https://archivesonline.wcc.govt.nz/nodes/view/10216
- Heritage NZ wharf gates and railings, identifying quays and street intersections:
  https://www.heritage.org.nz/list-details/1447/1447
- National Library's 1933 Te Aro reclamation plan records the historic Cable,
  Barnett, Chaffers and Herd street names:
  https://natlib.govt.nz/records/22894375
- WCC 1971–73 record sheets include older property boundaries, street
  addresses and footprints: https://archivesonline.wcc.govt.nz/nodes/view/1568

Those archival series are leads for subsequent measured boundary work; no
unverified lot lines have been fabricated. The map remains a building-survey
tool, not a legal survey, and users can correct outlines using the existing
trace-and-export workflow.

## Editable footprint and modern reference layers

On `/survey`, selecting a building reveals its exact draft polygon, square
corner grips, a centre move grip and a rotation grip. Drag individual corners,
translate the full polygon, rotate it (Shift snaps to 15°), or enter the centre
and long-axis angle numerically. Insert or remove corners and undo geometry
changes. A Three.js massing preview extrudes the footprint to the entered height
(or a clearly labelled 10 m placeholder); recorded roof styles are not yet
modelled. Dimensions are minimum-area bounding-rectangle dimensions; the angle
is clockwise from the game's positive x axis, modulo 180°.

Enable **Modern reference → Load LINZ in view** for current LINZ NZ Building
Outlines (roof polygons) and NZ Addresses (points), both CC BY 4.0. These are
present-day references, not evidence of 1993 ground footprints or addresses.
The requests use WGS84 and the existing game coordinate transform. Reference
points can be selected, addresses attached, and simple roof polygons copied into
a draft. Complex roofs with holes are deliberately not copied as solids. The
optional snap toggle snaps a dragged corner to the nearest visible modern roof
vertex. A WGS84 GeoJSON import is available if the live service is unavailable.
Mapbox Streets can optionally be blended with the aerial using an existing
VITE_MAPBOX_TOKEN or a public pk. token supplied in the editor; no secret token
is needed. Alignment is limited by the existing aerial calibration.

Drafts include source, address evidence, historical review status, storeys, roof
type, first/last year, coordinates and measured dimensions. The v1 survey
format and local-storage key remain compatible; exports can be brought back for
review. No live racing-scene models or circuit paths are written by the editor.


## Street-aligned scenery corrections

The live catalogue and scene now share explicit visual footprint fits for 31 traced buildings along the quay, cross streets and Cable/Wakefield blocks. These are clipped to the working street corridors, not measured property boundaries. The unmodified aerial traces remain in geodata.js. Larger reductions and unresolved named landmark overlaps are noted in the survey; the historic circuit centreline and era layouts are unchanged. The dock-access background road ends west of the terminal rather than running through it.

The 2007 GWRC consent urban design review §§2.5.16–18 gives the original Overseas Passenger Terminal as 191 m main volume, 224 m including the lower southern elements, and 16.8 m wide. The model uses those dimensions, a lower southern wing, and the 1988 wharf axis. Exact height, roof details and position remain estimates. Source: https://www.gw.govt.nz/assets/Documents/2009/07/4948_CapitalWharfLimi_s9964.pdf . The wharf itself was 256 m by 35.5 m, not the building.


### Pre-race map and placement review

Race setup now has the existing race controls, weather, graphics, and three ground modes before the start. The north-up map uses the active year's catalogue and same world coordinates as the playable circuit. Select the city quays, Cable Street or Chaffers for closer inspection; compare the aerial, diagram, or modern Mapbox streets when a public token is configured. In the game, G or the pause-menu Street guide control toggles the reference ribbons independently of H (Retrolens / Mapbox satellite). The ribbons are visual only and do not alter the driving surface or physics.

The 1993 survey highlights footprint polygons crossed by a reference street centreline, and reports a local road axis and crossing length while editing. Four candidate crossings remain after the prior visual street fits: Chaffers St warehouse (west), Chaffers St depot sheds, AMP Building and Railway Station. This is not a claim that those buildings are wrong: check the period base footprint and the street trace, particularly in the 1988 extension, against the aerial and modern reference. Do not clip or rotate the retained landmarks solely to satisfy approximate survey lines.
