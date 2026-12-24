# USask Tunnel – 3D Model Context

Research gathered 2026-12-23 for building an interactive 3D model of the University of Saskatchewan (Saskatoon) tunnel and skywalk network.

## 1. What the network is

- About **1.5 km of tunnels and skywalks around The Bowl**, connecting **more than 20 buildings** (USask Maps, Admissions and CGPS pages). Most of the core campus can be walked without going outside.
- **The Bowl** is the oval green at the centre of campus. The original 1910s–60s buildings were laid out around it and later linked by tunnels and skywalks (Wikipedia).
- It has three kinds of connection:
  1. **Tunnels**: below-ground corridors.
  2. **Skywalks**: enclosed bridges at about level 1–2, above grade.
  3. **Conjoined buildings**: buildings that touch and share interior corridors, so no separate link is needed.
- **Shape:** one **loop around the Bowl** plus a **science spur** going east to Engineering.

```
Loop:  Health Sciences ─tunnel─ Arts ─sky─ Thorvaldson ─sky─ Geology ═ W.P. Thompson ═ Physics
         ─tunnel─ Peter MacKinnon ─tunnel─ Saskatchewan Hall ─tunnel─ Qu'Appelle Add. ─(?)─
         Place Riel ═ Murray ─tunnel─ Arts            (═ = conjoined)
Spur:  W.P. Thompson ═ CSRB ─sky (over Science Place)─ Agriculture ─sky (T)─ Engineering / Archaeology
```

## 2. Link inventory (official maps, cross-checked with OSM)

| # | From → To | Type | Evidence | Span |
|---|-----------|------|----------|------|
| 1 | Arts → Thorvaldson | Skywalk | Campus map: above-ground. OSM: covered bridge, level 1 | ~49 m |
| 2 | Thorvaldson → Geology | Skywalk | Campus map + OSM covered bridge, level 1 | ~45 m |
| 3 | CSRB → Agriculture (over Science Place) | Skywalk | Campus map + OSM covered bridge, level 1 | ~66 m |
| 4 | Agriculture → Engineering, branch to Archaeology | Skywalk (T-shape) | Campus map: above-ground | ~60 m |
| 5 | Arts → Murray, branch to Gordon Oakes Red Bear | Tunnel ("Arts Tunnel") | Campus map: below-ground. Has a Tim Hortons | — |
| 6 | Health Sciences → Arts Tunnel / Gordon Oakes (under Campus Dr) | Tunnel | Campus map: below-ground | ~64 m |
| 7 | Murray → Place Riel (Lower Place Riel) | Tunnel | Campus map: below-ground. ISSAC is in the Place Riel–Arts tunnel | — |
| 8 | Place Riel / Marquis → Qu'Appelle Hall Addition | **Disputed** | Campus map: above-ground. Tunnel map: tunnel | ~12 m |
| 9 | Qu'Appelle Addition → Saskatchewan Hall | Tunnel | Campus map: below-ground | ~35 m |
| 10 | Saskatchewan Hall → Peter MacKinnon | Tunnel | Campus map: below-ground | ~32 m |
| 11 | Physics → Peter MacKinnon (by Nobel Plaza) | Tunnel | Campus map: below-ground | ~37 m |

The tunnel map (2026) labels every red link "Tunnels" generically. The campus map (Oct 2025) separates **below-ground** links (dashed outline) from **above-ground** links (solid outline). This document uses the campus map's classification. Spans are rough, measured from the map shapes. The Arts → Murray → Place Riel corridor is drawn as one merged shape, so its pieces have no reliable separate lengths.

**Assumed conjoined pairs** (touching footprints on the maps): Arts–Law–Edwards; Arts–Gordon Oakes; Thorvaldson–Spinks Addition; Geology–W.P. Thompson–Physics; W.P. Thompson–CSRB; Murray–Place Riel–Marquis; Qu'Appelle Hall–Qu'Appelle Addition; Saskatchewan–Athabasca; Peter MacKinnon–Administration; Agriculture–Kirk Hall; Health Sciences–Royal University Hospital.

**Not on the network:** Memorial Union Building, PAC, Education, St. Thomas More, Observatory.

## 3. Points of interest (useful for hotspots or labels)

- **Arts Tunnel:** Tim Hortons, and ISSAC (International Student and Study Abroad Centre) in the tunnel between Place Riel and Arts.
- **Place Riel:** transit hub, Lower Place Riel food court, USSU, info centre.
- **Geology:** T-Rex cast, Science Library, Tim Hortons, museum.
- **Murray:** main library, IT support.
- **Marquis Hall:** Marquis Culinary Centre, Tim Hortons in Lower Marquis.
- **Health Sciences:** Tim Hortons, Health Sciences Library. D-Wing and E-Wing.
- **Peter MacKinnon (College Building, 1913):** museum and gallery icon on the map.
- **Thorvaldson:** Gothic-style chemistry building.

## 4. Geometry: data files ready to use

All coordinates are local metres with origin **52.1310 N, -106.6330 W** (near The Bowl). **x = east, z = south**, which drops straight into a Three.js scene (y = up).

| File | Contents |
|------|----------|
| `reference/data/tunnel-network.json` | **Main file.** 27 buildings (OSM footprint polygons, centre, estimated storeys, notes), 11 links (type, outline polygon, notes), conjoined pairs, loop order |
| `reference/data/osm-core-local.json` | All 487 OSM buildings in the core area, as local-metre polygons with tags (for context buildings) |
| `reference/data/links-local-m.json` | Raw link polygons transformed from the PDF, plus the PDF→metres affine matrix |
| `reference/data/campus-map-vectors.json` | Raw vector extraction from the campus map PDF (360 buildings, links, 992 text labels), in PDF points |
| `reference/osm/usask-core.osm` | Raw OSM XML download (bbox -106.642,52.124,-106.623,52.137) |
| `reference/maps/*.pdf` | Official maps: tunnel map 2026, campus map Oct 2025, older 2016 and PAC maps |
| `reference/maps/network-check.png` | Plot that checks the alignment (blue = skywalk, red = tunnel, orange = disputed) |

**Alignment quality:** the PDF was fitted to OSM with an affine transform plus ICP on 61 building matches. Median residual is **1.6 m** and p90 is 6.2 m. 1 PDF point ≈ 1.76 m.

## 5. Gaps and things to verify

- **Building heights:** OSM has storey counts for only 5 core buildings (Admin 3, PMB 3, Agriculture 6, Gordon Oakes 2, PAC 3). The rest in `tunnel-network.json` are **estimates**. Check them on site, in Google Earth 3D, or from the USask Facilities space inventory.
- **Tunnel depth and skywalk level:** no source gives them. The OSM skywalks are tagged `level=1`. A reasonable modelling default is tunnels at about -4 m (basement level) and skywalks at about +4 m to +8 m (level 1–2).
- **Link 8 (Place Riel → Qu'Appelle Addition):** the two maps disagree on its type.
- **Utility/steam tunnels:** these are a separate, non-public system. No public layout exists, so leave them out.
- **Tour video:** now downloaded and indexed. See [reference/video/FRAMES.md](reference/video/FRAMES.md) (https://youtu.be/gjWCy_jL9uA). It confirms the loop order and the official **1.5 km / 12 min / 1400 steps** figures. It shows a stair drop from Place Riel into the Arts Tunnel and the Arts Ramp climbing up to skywalk level. The narration also mentions a tunnel to **Louis' (MUB)**, which the maps don't show.
- **Hours and accessibility:** not published per segment. The accessible entrances (1–13) are on the campus map legend.

## 6. Suggested build approach

- **Stack:** a single `index.html` with **Three.js** from a CDN (ES modules) and no build step. Node/npm is not installed on this machine, and Python 3.15 + PyMuPDF are available for data prep.
- **Scene:** ground plane with The Bowl oval. Network buildings get extruded OSM footprints (teal, semi-transparent so tunnels show through). Other campus buildings are grey context blocks. Tunnels are red tubes below ground, and skywalks are blue boxes at level 1–2.
- **Interaction:**
  - OrbitControls.
  - Click a building or link for its info panel.
  - Toggles: show/hide above-ground, x-ray mode, tunnels only.
  - Route finder: shortest indoor path between two buildings over the graph.
  - Optional first-person "walk the tunnel" camera along the loop.

## 7. Sources

- USask tunnel map (Sept 2026): https://maps.usask.ca/documents/usask-tunnel_map-web.pdf
- USask campus map (Oct 2025): https://maps.usask.ca/documents/campus-map.pdf
- USask Maps hub: https://maps.usask.ca/ · interactive story map: https://storymaps.arcgis.com/stories/73558aac156f41858fe4f4be232bbe49
- CGPS first time on campus: https://cgps.usask.ca/onboarding/arrival/first-time-on-campus.php
- Admissions campus tours: https://admissions.usask.ca/tours-and-events/campus-tours.php
- Wikipedia, University of Saskatchewan: https://en.wikipedia.org/wiki/University_of_Saskatchewan
- OpenStreetMap contributors (ODbL), downloaded 2026-12-23. Attribution is required if the model is published.
