"""Build the Moray airfields from the reviewed OSM extract. Python 3.11+, shapely 2.
To refresh from the two map.json downloads (also needs pyproj), pass their paths
in Lossiemouth, Kinloss order. Review changes against docs/airfields.md before use.
Data © OpenStreetMap contributors, ODbL 1.0. Coordinates in metres east/north.
"""
import json
import math
from pathlib import Path
import sys

from shapely import LineString, Polygon, Point, MultiPoint, union_all
from shapely.ops import nearest_points

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "scripts/moray-aeroways.json"
FIELDS = ("lossiemouth", "kinloss")

# Explicit allowlists. In particular, no Atlantic/Poseidon, QRA extensions,
# new southern flight line, wash/test facilities or USN taxiway spurs.
LOSSIE = {
    "runway": [144867378, 29237888],
    "tower": [9044259675],
    "exclude": [1087593569, 1262713305, 977422705],  # modern or undated OS stand-ins
    "hangar": [78034262, 78034266, 78045200, 78045227, 78045944,
               78058777, 78058794, 78059295, 78059300],
    "shelter": [78045173, 78045176, 78045196, 78045198, 78045955, 78045956,
                78045960, 78045962, 78045965, 78036467, *range(1087341048, 1087341055), 1087341057],
    "apron": [78041388, 78041391, 78041395, 78041400, 78041404, 78041623, 78042182,
              78048786, 78048788, 78048789, 78048791, 78048792, 183512424, 183512434,
              977419596, 977419597, 977419598, 977419600, 977419614, 977422695,
              977422697, 977422702, 977577611, 977577612, 977577613],
    "taxiway": [*range(42473803, 42473810), 60007017, 78032629, 78032653, 78041414,
                87201182, 87201183, 87201186, 87201192, 183512425, 183512429, 183512430, 183512433, 977419595, *range(977419601, 977419605),
                *range(977419606, 977419610), 977419610, 977419615,
                977419617, 977419620, 977419621, 977419624, 977419625, 977422698, 977422699, 977422700, 977422701, 977422704,
                977422718, 977424239, 977424240, 977424241, 977424242, 977424243,
                *range(977577603, 977577609), 977577614, 977577615, *range(1083882440, 1083882444), 1083882445,
                1123198450, 1123198452, 1123198453, *range(1518510373, 1518510383)],
}
KINLOSS = {
    "runway": [34600978],
    "tower": [9243727630],
    "hangar": [53163954, 53163966, 53163969, 53163973, *range(718365956, 718365965), 772209191],
    "apron": [42472175, 42472177, 42472180, 42472181, 42472183, 42472184, 42472186, 42472187, 42472188, *range(42472190, 42472195),
              469933278, 1001456760, 1001456761, 1001456800, 1001469886, 1082546236, 1082546237, 1082546238],
    "taxiway": [34601043, 34601093, 34601106, 34601170, 34601253, 34601266, 34601267,
                34601270, 34601271, 34601274, 34601289, 34601292, 34601436, *range(42465345, 42465353),
                42467136, 42472182, 42472195, 42472196, 42472197, 469933155, 469933190,
                469933193, 469933195, 1001467283, 1082546235, 1082551924, 1001456792, 1001456793, 1001456796, 1001456798],
}


def extract(file, selection):
    from pyproj import Transformer
    grid = Transformer.from_crs(4326, 27700)
    # Centre of post (0,0) in scripts/build-terrain.py, not the tile corner.
    terrain = json.loads((ROOT / "src/terrainManifest.json").read_text())
    elements = { (e["type"], e["id"]): e for e in json.loads(Path(file).read_text())["elements"] }

    def project(node):
        x, z = grid.transform(node["lat"], node["lon"])
        return [round(x - 220025 + terrain["westMetres"], 1), round(z - 770025 + terrain["southMetres"], 1)]

    features = {}
    for kind, ids in selection.items():
        for key in ids:
            item = elements["node" if kind == "tower" else "way", key]
            tags = item["tags"]
            assert tags.get("aeroway", tags.get("disused:aeroway")) == ("hangar" if kind in ("shelter", "exclude") else kind), key
            points = [project(elements["node", n]) for n in item.get("nodes", [key])]
            features[str(key)] = dict(points=points, width=tags.get("width"))
    return features


def runway(points, numbers, length, displaced, anchor):
    # Mapped axes include different amounts of stopway and displaced pavement.
    a, b = points[0], points[-1]
    angle = math.atan2(b[0]-a[0], b[1]-a[1])
    mid = [round((x+y)/2 + anchor * d, 2) for x, y, d in zip(a, b, (math.sin(angle), math.cos(angle)))]
    return dict(numbers=numbers.split("/"), centre=mid, heading=round(angle, 7),
                length=length, width=46, displaced=displaced)


def hangar(points, shelter):
    rect = Polygon(points).minimum_rotated_rectangle
    corners = list(rect.exterior.coords)
    a, b = max(zip(corners, corners[1:]), key=lambda edge: math.dist(*edge))
    depth = math.dist(a, b)
    return dict(centre=[round(v, 1) for v in rect.centroid.coords[0]],
                heading=round(math.atan2(b[0]-a[0], b[1]-a[1]) % math.pi, 6),
                depth=round(depth, 1), width=round(rect.area/depth, 1),
                height=9 if shelter else 15, shelter=shelter)


def build(name, source, selection):
    lossie = name == "lossiemouth"

    def points(key):
        return source[str(key)]["points"]

    # EGQS 10 starts 98 m before its landing threshold. Anchor the opposite end.
    if lossie:
        runways = [runway(points(144867378), "05/23", 2771, [0, 93], 0),
                   runway(points(29237888), "10/28", 1849, [98, 0],
                          (math.dist(points(29237888)[0], points(29237888)[-1]) - 1849)/2)]
        # Inferred stand centres inside the charted eastern flight line (A South).
        stands = [[942 + 4*i, 479 - 33*i] for i in range(7)]
    else:
        runways = [runway(points(34600978), "08/26", 2311, [0, 0], 0)]
        stands = [[-14155 + 65*i, -6569 - 4.5*i] for i in range(7)]

    taxiways = []
    for key in selection["taxiway"]:
        line = LineString(points(key)).simplify(0.8)
        width = int(source[str(key)]["width"] or (16 if lossie else 23))
        taxiways.append(dict(points=list(line.coords), width=width))
    # The map separates individual parking strips from the pavement carrying the
    # taxilanes. Rejoin the contiguous hardstandings visible on the station charts.
    join = {1001456760: 1001456761, 1082546237: 1082546238, 1001456800: 42472196}
    routes = union_all([LineString(t["points"]) for t in taxiways])
    pavement = union_all([LineString(t["points"]).buffer(t["width"]/2) for t in taxiways])
    aprons = []
    for key in selection["apron"]:
        apron = Polygon(points(key))
        if key in join.values():
            continue
        if key in join:
            apron = MultiPoint(points(key) + points(join[key])).convex_hull
        if key == 183512434:  # A South runs up to the eastern taxi lane
            apron = MultiPoint(points(key) + [p for p in points(1083882440) if 149 <= p[1] <= 500]).convex_hull
        if key == 78042182:  # retain the charted diagonal hardstanding only
            apron = apron.intersection(LineString(points(60007017)).buffer(95))
        # Close the narrow gaps between the southern HAS pads and B Loop.
        # These short throats are inferred, not individually surveyed.
        if apron.disjoint(pavement):
            assert lossie and apron.distance(pavement) < 17, key
            start, end = nearest_points(apron, routes)
            apron = apron.union(LineString([start, end]).buffer(5, quad_segs=3))
        outline = list(apron.simplify(0.8).exterior.coords)[:-1]
        aprons.append([[round(x, 1), round(z, 1)] for x, z in outline])
    for stand in stands:
        assert any(Polygon(p).contains(Point(stand).buffer(10)) for p in aprons), stand
    for r in runways:
        dx, dz = math.sin(r["heading"]), math.cos(r["heading"])
        x, z = r["centre"]
        axis = [(x + dx*d, z + dz*d) for d in (-r["length"]/2, r["length"]/2)]
        pavement = pavement.union(LineString(axis).buffer(r["width"]/2, cap_style="flat"))
    assert union_all([pavement, *map(Polygon, aprons)]).geom_type == "Polygon", "isolated pavement"
    return dict(id=name, icao="EGQS" if lossie else "EGQK", elevation=round((42 if lossie else 22)*0.3048, 4),
                runways=runways, taxiways=taxiways, aprons=aprons,
                hangars=[hangar(points(k), kind == "shelter") for kind in ("hangar", "shelter")
                         for k in selection.get(kind, [])],
                excludeBuildings=[points(k)[:-1] for k in selection.get("exclude", [])],
                tower=points(selection["tower"][0])[0],
                stands=[dict(position=p, heading=1.45 if lossie else 3.07, leadIn=53 if lossie else 64, type="buccaneer") for p in stands])


if __name__ == "__main__":
    if len(sys.argv) == 3:
        raw = {**extract(sys.argv[1], LOSSIE), **extract(sys.argv[2], KINLOSS)}
        SOURCE.write_text("{\n" + ",\n".join(f'  "{k}": {json.dumps(v)}' for k,v in raw.items()) + "\n}\n")
    source = json.loads(SOURCE.read_text())
    for name, selection in zip(FIELDS, (LOSSIE, KINLOSS)):
        field = build(name, source, selection)
        rows = []
        for key, value in field.items():
            data = json.dumps(value)
            if key in ("runways", "taxiways", "aprons", "hangars", "stands"):
                data = "[\n    " + ",\n    ".join(map(json.dumps, value)) + "\n  ]"
            rows.append(f'  "{key}": {data}')
        (ROOT / f"src/airfields/{name}.json").write_text("{\n" + ",\n".join(rows) + "\n}\n")
