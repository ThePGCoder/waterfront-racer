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
