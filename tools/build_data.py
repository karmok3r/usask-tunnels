"""Build site/data.json for the 3D model from the reference data.

Run from the project root:  python -I tools/build_data.py
Coordinates: metres, x = east, z = south, origin 52.1310 N, -106.6330 W.
"""
import json, math
import numpy as np

ROOT = "."
net = json.load(open(f"{ROOT}/reference/data/tunnel-network.json"))
osm = json.load(open(f"{ROOT}/reference/data/osm-core-local.json"))
M = np.array(json.load(open(f"{ROOT}/reference/data/links-local-m.json"))["affine_pdf_to_local_m"])
BOUNDS = (-560, 360, -330, 230)  # xmin, xmax, zmin, zmax of the model
STOREY = 4.0                      # metres per storey (assumed)
TUNNEL_Y, SKY_Y = -4.5, 5.0       # walking-floor heights (assumed; no source gives depths)

def r1(pts):
    return [[round(x, 1), round(z, 1)] for x, z in pts]

def inside(pts):
    P = np.array(pts)
    c = P.mean(0)
    return BOUNDS[0] < c[0] < BOUNDS[1] and BOUNDS[2] < c[1] < BOUNDS[3]

# ---------- network buildings ----------
VIDEO = {  # seconds into https://youtu.be/gjWCy_jL9uA
    "place_riel": 36, "arts": 72, "thorvaldson": 100, "geology": 116,
    "physics": 140, "pmb": 158, "sask_hall": 174,
}
on_network = {"mub", "pac", "education"}
NOTES = {
    "mub": "Not on the mapped network. The tour video says the residence tunnels also reach Louis' in this building; unverified.",
    "pac": "Not on the mapped network.",
    "place_riel": "Start and end of the official tour. Transit hub with a food court in Lower Place Riel.",
    "geology": "Museum of Natural Sciences atrium, Science Library and a Tim Hortons.",
    "physics": "Yellow-and-black mural wall seen in the tour video.",
}
buildings = []
net_names = set()
def area(p):
    P = np.array(p); x, z = P[:, 0], P[:, 1]
    return abs((x * np.roll(z, -1) - np.roll(x, -1) * z).sum()) / 2
for b in net["buildings"]:
    big = max(b["footprints_m"], key=area)
    if not inside(big):
        continue
    buildings.append({
        "id": b["id"], "name": b["name"], "storeys": b["est_storeys"],
        "storeysSrc": "OSM" if b["storeys_source"].startswith("OSM") else "estimate",
        "notes": NOTES.get(b["id"], b["notes"]), "c": [round(float(v), 1) for v in np.array(big).mean(0)],
        "fp": [r1(p) for p in b["footprints_m"]],
        "net": b["id"] not in on_network, "t": VIDEO.get(b["id"]),
    })
net_osm_names = {"Arts", "Law", "Edwards School of Business", "Gordon Oakes Red Bear Student Centre", "Health Sciences",
    "E-Wing Expansion", "Murray Building", "Place Riel", "Marquis Hall", "Qu'Appele Hall addition", "Qu'Appele Hall",
    "Saskatchewan Hall", "Athabasca Hall", "Peter MacKinnon Building", "Administration", "Physics", "Geology",
    "W.P Thompson", "Collaborative Science Research Building", "Thorvaldson", "Agriculture Building", "Kirk Hall",
    "Engineering", "Archaeology", "John Mitchell", "Memorial Union Building", "Kinesiology Physical Activity Centre",
    "College of Education"}

# ---------- context buildings ----------
ctx = []
for b in osm["buildings"]:
    t = b["tags"]
    if t.get("name") in net_osm_names:
        continue
    for p in ([b["pts"]] if "pts" in b else b.get("outers", [])):
        if len(p) < 4 or not inside(p):
            continue
        lv = t.get("building:levels", "")
        try:
            lv = max(int(x) for x in lv.split(",")) if lv else None
        except ValueError:
            lv = None
        h = float(t["height"]) if t.get("height", "").replace(".", "").isdigit() else (lv or 2) * STOREY
        ctx.append({"n": t.get("name", ""), "h": round(min(h, 40), 1), "fp": r1(p)})

# ---------- links ----------
# Walk centrelines (x, z) traced from the map outlines. "y" gives a sloped floor (the Arts Ramp);
# otherwise the floor is at tunnelY or skyY by type. "edges" are the building pairs a link joins.
LINES = {
    "arts-thorvaldson":        [[-300, -176], [-275, -175], [-244, -165], [-232, -160]],
    "thorvaldson-geology":     [[-180, -127], [-137, -103], [-128, -98]],
    "csrb-agriculture":        [[-50, -178], [18, -201], [30, -205]],
    "agriculture-engineering": [[145, -164], [168, -146], [195, -128]],
    "agri-archaeology":        [[168, -146], [161, -125], [158, -116]],
    "arts-ramp":               [[-292, -92], [-295, -120], [-298, -150], [-300, -176]],
    "arts-tunnel":             [[-292, -92], [-280, -45], [-262, -30], [-246, -18], [-236, 8], [-240, 30]],
    "gordon-oakes-branch":     [[-283, -55], [-306, -66], [-322, -56]],
    "healthsci-tunnel":        [[-392, -6], [-356, -36], [-330, -54]],
    "placeriel-quappelleadd":  [[-188, 58], [-173, 66], [-165, 70]],
    "quappelleadd-saskhall":   [[-136, 66], [-97, 81], [-85, 84]],
    "saskhall-pmb":            [[-38, 68], [-30, 65], [-2, 52], [8, 48]],
    "physics-pmb":             [[2, -24], [4, -17], [24, 13], [26, 22]],
}
# id, name, type, style, width m, edges, video second, notes
LINKS = [
    ("arts-thorvaldson", "Arts Skywalk", "skywalk", "glass", 3.6, [("arts", "thorvaldson")], 84,
     "Glazed both sides, with views of Thorvaldson's Gothic towers. OSM: covered footbridge, level 1."),
    ("thorvaldson-geology", "Thorvaldson Skywalk", "skywalk", "glass", 2.8, [("thorvaldson", "geology")], 104,
     "Long, narrow skywalk with angled glazing. OSM: covered footbridge, level 1."),
    ("csrb-agriculture", "Science Place skywalk", "skywalk", "glass", 3.4, [("csrb", "agriculture")], None,
     "Crosses Science Place. OSM: covered footbridge, level 1."),
    ("agriculture-engineering", "Engineering skywalk", "skywalk", "glass", 3.4, [("agriculture", "engineering")], None,
     "T-shaped skywalk; the branch drops to Archaeology."),
    ("agri-archaeology", "Archaeology branch", "skywalk", "glass", 3.0, [("agriculture", "archaeology"), ("engineering", "archaeology")], None,
     "Branch of the T-shaped Engineering skywalk."),
    ("arts-ramp", "Arts Ramp", "ramp", "glass", 4.0, [], 72,
     "Long glazed ramp inside Arts, climbing from the Arts Tunnel to the Arts Skywalk. Route of the ramp inside the building is approximate."),
    ("arts-tunnel", "Arts Tunnel", "tunnel", "mural", 5.0, [("arts", "place_riel")], 46,
     "One of the busiest routes on campus. Tim Hortons, ISSAC lounge, murals. Stairs drop into it from Place Riel."),
    ("gordon-oakes-branch", "Gordon Oakes branch", "tunnel", "plain", 3.6, [("arts", "gordon_oakes")], 70,
     "Short branch off the Arts Tunnel into Gordon Oakes Red Bear Student Centre."),
    ("healthsci-tunnel", "Health Sciences tunnel", "tunnel", "plain", 3.6, [("health_sci", "gordon_oakes")], None,
     "Runs under Campus Drive."),
    ("placeriel-quappelleadd", "Place Riel – Qu'Appelle link", "tunnel", "plain", 3.4,
     [("place_riel", "quappelle_add"), ("marquis", "quappelle_add")], None,
     "The campus map shows this as above ground; the tunnel map shows it as a tunnel. Not verified."),
    ("quappelleadd-saskhall", "Voyageur Place tunnel", "tunnel", "utility", 3.2,
     [("quappelle_add", "sask_hall"), ("quappelle", "sask_hall")], 170, "Residence tunnel, utility-basement look."),
    ("saskhall-pmb", "Saskatchewan Hall tunnel", "tunnel", "utility", 3.2, [("sask_hall", "pmb")], 164,
     "Teal steel doors and exposed pipes."),
    ("physics-pmb", "Physics tunnel", "tunnel", "plain", 3.4, [("physics", "pmb")], 150,
     "Runs under Nobel Plaza from Physics to the Peter MacKinnon Building."),
]
links = []
for lid, name, typ, style, width, edges, t, notes in LINKS:
    l = {"id": lid, "name": name, "type": typ, "style": style, "w": width, "edges": edges, "t": t,
         "notes": notes, "line": LINES[lid]}
    if typ == "ramp":
        l["y"] = [TUNNEL_Y, SKY_Y]
    links.append(l)

CONJOINED = [("arts", "law"), ("arts", "esb"), ("geology", "wpt"), ("wpt", "physics"), ("wpt", "csrb"),
             ("place_riel", "marquis"), ("quappelle", "quappelle_add"), ("sask_hall", "athabasca"),
             ("pmb", "admin"), ("agriculture", "kirk"), ("arts", "gordon_oakes"), ("murray", "place_riel")]

out = {
    "meta": {"origin": [52.1310, -106.6330], "kLon": 111320 * math.cos(math.radians(52.1310)), "kLat": 110574,
             "storey": STOREY, "tunnelY": TUNNEL_Y, "skyY": SKY_Y, "bounds": BOUNDS,
             "video": "https://youtu.be/gjWCy_jL9uA"},
    "buildings": buildings, "links": links, "conjoined": CONJOINED, "ctx": ctx,
}
import os
os.makedirs(f"{ROOT}/site", exist_ok=True)
s = json.dumps(out, separators=(",", ":"))
open(f"{ROOT}/site/data.json", "w", encoding="utf-8").write(s)
print(f"site/data.json {len(s)/1024:.0f} KB | buildings {len(buildings)} ctx {len(ctx)} links {len(links)}")
