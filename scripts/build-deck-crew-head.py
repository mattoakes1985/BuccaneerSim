"""Extract the lower face from the CC0 MakeHuman base OBJ for the deck crew."""
import argparse
import json
from pathlib import Path


def extract(source):
    vertices = []
    faces = []
    group = ""
    for line in source.read_text().splitlines():
        if line.startswith("v "):
            vertices.append(tuple(map(float, line.split()[1:4])))
        elif line.startswith("g "):
            group = line.split()[1]
        elif group == "body" and line.startswith("f "):
            faces.append([int(corner.split("/")[0]) - 1 for corner in line.split()[1:]])
    clusters = {}
    triangles = []
    seen = set()
    for face in faces:
        # Retain the brows and lower face. The cranial and goggles cover the rest.
        if any(not (6.0 < vertices[i][1] < 7.64) for i in face):
            continue
        face_ids = []
        for i in face:
            position = vertices[i]
            key = tuple(round(value / .195) for value in position)
            if key not in clusters:
                clusters[key] = (len(clusters), set())
            index, positions = clusters[key]
            positions.add(position)
            face_ids.append(index)
        a, b, c, d = face_ids
        for triangle in [(a, c, b), (a, d, c)]:
            key = tuple(sorted(triangle))
            if len(set(key)) == 3 and key not in seen:
                seen.add(key)
                triangles.extend(triangle)
    positions = []
    for _, points in clusters.values():
        x, y, z = [sum(values) / len(points) for values in zip(*sorted(points))]
        positions.extend(round(coord, 5) for coord in (x * .105, (y - 7.14) * .105, (z - .67) * .105))
    return {"positions": positions, "indices": triangles}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("makehuman_obj", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(extract(args.makehuman_obj), separators=(",", ":")) + "\n")
