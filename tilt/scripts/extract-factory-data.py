#!/usr/bin/env python3
"""Rebuild four factory geometry assets from the original 22-page manuscript PDF.

The extractor was verified with Python 3.12 and PyMuPDF 1.26.6 (Python 3.10+).
Install its only external dependency in a Python environment with:

    python -m pip install PyMuPDF==1.26.6

From the project directory:

    python scripts/extract-factory-data.py /path/to/manuscript.pdf --check
    python scripts/extract-factory-data.py /path/to/manuscript.pdf --output ./geometry

The input is the 6 December 2026 draft of "Replication Factories under
Deterministic External Global Control". Its SHA-256 is
2e85c5c3a929f4d5b8ca06ae205961fbde3aa4e74198b3191c0cfea1650216cb.
The public app uses the already-generated JSON and has no PDF or Python dependency.
"""

import argparse
from collections import Counter
import json
from pathlib import Path

WIDTH, HEIGHT = 548, 122
BANK_WIDTH = 136
DIRECTIONS = {"U": (0, -1), "R": (1, 0), "D": (0, 1), "L": (-1, 0)}


def read_factory_cells(page):
    """Read vector rectangles from Figure 8 on manuscript page 10."""
    squares = [
        drawing for drawing in page.get_drawings()
        if drawing.get("fill")
        and len(drawing["items"]) == 1
        and drawing["items"][0][0] == "re"
    ]
    if not squares:
        raise ValueError("Figure 8 contains no recognized vector cells.")
    left = min(drawing["rect"].x0 for drawing in squares)
    top = min(drawing["rect"].y0 for drawing in squares)
    cells = {}
    for drawing in squares:
        rect = drawing["rect"]
        x = (rect.x0 - left) / 0.853857
        y = (rect.y0 - top) / 0.85436
        if max(abs(x - round(x)), abs(y - round(y))) > 0.05:
            raise ValueError("The Figure 8 rectangle coordinates do not match the reference grid.")
        cell = (round(x), round(y))
        if cell in cells:
            raise ValueError(f"Figure 8 has overlapping rectangles at {cell}.")
        red, _, blue = drawing["fill"]
        cells[cell] = "r" if red == 1 else "b" if blue == 1 else "#"
    if Counter(cells.values()) != {"#": 6405, "r": 64, "b": 452}:
        raise ValueError("Expected 6,405 walls, 64 red tiles and 452 blue tiles in Figure 8.")
    return cells


def read_wall_cells(page, pitch, origin, scale, minimum_x=0):
    """Quantize only the gray filled and stroked unit rectangles from a panel."""
    result = set()
    for drawing in page.get_drawings():
        rect = drawing["rect"]
        if rect.x0 < minimum_x or drawing["type"] != "fs":
            continue
        if abs(rect.width - pitch) > 0.02 or abs(rect.height - pitch) > 0.02:
            continue
        color = drawing.get("fill")
        if color and all(abs(value - 104 / 255) <= 0.001 for value in color):
            x = round((rect.x0 - origin[0]) / scale[0])
            y = round((rect.y0 - origin[1]) / scale[1])
            result.add((x, y))
    return result


def read_figures(pdf):
    if len(pdf) != 22:
        raise ValueError(f"Expected the 22-page reference manuscript, found {len(pdf)} pages.")
    drop = read_factory_cells(pdf[9])
    # Local origins are calibrated against identifiable cells of the drawn panels.
    column = read_wall_cells(pdf[14], 2.61, (492.02 - 35 * 2.6107, 174.97 - 39 * 2.6084),
                             (2.6107, 2.6084), minimum_x=392)
    red_template = [
        drawing["rect"] for drawing in pdf[20].get_drawings()
        if drawing.get("fill") == (1.0, 0.0, 0.0)
        and abs(drawing["rect"].width - 2.77) < 0.02
        and abs(drawing["rect"].height - 2.77) < 0.02
    ]
    if len(red_template) != 10:
        raise ValueError("Could not locate Figure 17's ten-cell template on page 21.")
    origin = (min(rect.x0 for rect in red_template) - 125 * 2.7727,
              min(rect.y0 for rect in red_template) - 29 * 2.7727)
    horizon = read_wall_cells(pdf[20], 2.77, origin, (2.7727, 2.7727))
    if len(column) != 344 or len(horizon) != 1033:
        raise ValueError("The wall counts in Figures 13(c) and 17 do not match the reference.")
    return drop, column, horizon


def slide(position, direction, walls):
    dx, dy = DIRECTIONS[direction]
    x, y = position
    while (x + dx, y + dy) not in walls:
        x, y = x + dx, y + dy
        if not (0 <= x < WIDTH and 0 <= y < HEIGHT):
            return None
    return x, y


def initial_discharges(bank, fuel, walls):
    """Order the separated particles of one stock hopper by arrival at its comb."""
    comb = (77 + BANK_WIDTH * bank, 52)
    events = []
    for origin in fuel:
        if origin[0] // BANK_WIDTH != bank or origin[1] < 100:
            continue
        point = origin
        for tilt, direction in enumerate("URDL" * 55):
            point = slide(point, direction, walls)
            if point is None:
                break
            if point == comb:
                events.append((tilt, origin))
                break
    if len(events) < 45 or len({time for time, _ in events}) != len(events):
        raise ValueError(f"Hopper {bank + 1} did not yield 45 distinct metered discharges.")
    return [origin for _, origin in sorted(events)]


def piece(coordinates, kind):
    return {"cells": [{"x": x, "y": y, "type": kind} for x, y in sorted(coordinates)]}


def material(identifier, name, color, glue=""):
    return dict(id=identifier, name=name, color=color, glues=[glue] * 4)


def drop_board(stock_walls, blue, discharges):
    walls = set(stock_walls)
    fuel = set(blue)
    instructions = []
    for bank in range(4):
        offset = BANK_WIDTH * bank
        # Deepen the exit cup and use the lower-left bend from Figure 3(b).
        walls.difference_update((offset + x, y) for x, y in
                                [(132, 92), (133, 92), (118, 95), (118, 96), (119, 96)])
        walls.update((offset + x, 93) for x in range(131, 135))
        walls.add((offset + 119, 95))
        if bank:
            # Connect the upper return path to the selector shaft drawn in Figure 7.
            walls.difference_update({(offset - 1, 2), (offset, 11)})
            walls.update((offset - 2, y) for y in range(2, 11))
            walls.update((offset, y) for y in range(3, 6))
            walls.update((offset - 3, y) for y in range(10, 13))
            walls.update({(offset - 2, 12), (offset - 1, 12)})
        # Capture the spent programming marker and leave the leading fuel slots empty.
        walls.update((offset + x, y) for x, y in [(84, 26), (85, 27), (84, 29), (83, 28)])
        fuel.difference_update(discharges[bank][:45])
        for slot in range(8):
            x, y = offset + 7 + 10 * slot, 9 + 2 * slot
            instructions.append(piece([(x, y), (x + 1, y)], "instruction"))
    particles = [
        piece([p], "programmer" if p == (1, 11) else "fuel") for p in sorted(fuel)
    ]
    types = [material("fuel", "Fuel", "#4377d2", "B"),
             material("instruction", "Instruction domino", "#cd443b"),
             material("programmer", "Programming marker", "#db9d25")]
    return dict(width=WIDTH, height=HEIGHT, walls=sorted(walls), pieces=particles + instructions,
                types=types, glueStrengths={"B": 1}, temperature=1, boundary="open", bondMode="step",
                outputs=[dict(side="E", min=85, max=90, name="Product")])


def inverted_hopper(stock_walls, initial_fuel):
    walls = {p for p in stock_walls if p[1] >= 100 and p[0] < 80}
    staged = []
    for point in initial_fuel[:12]:
        # Advance the original clock through UR, then rotate both geometry and
        # inventory 180 degrees to deliver on the horizon board's first D tilt.
        for direction in "UR":
            point = slide(point, direction, walls)
            if point is None:
                raise ValueError("A fuel cell left the source while staging the inverted hopper.")
        staged.append(point)
    def invert(points):
        return sorted((77 - x, 100 - y) for x, y in points)
    return {"walls": invert(walls), "fuel": invert(staged), "capacity": 12}


def build_assets(pdf):
    cells, column_walls, horizon_walls = read_figures(pdf)
    walls = {p for p, kind in cells.items() if kind == "#"}
    blue = {p for p, kind in cells.items() if kind == "b" and (p == (1, 11) or p[1] != 11)}
    discharge_order = [initial_discharges(bank, blue, walls) for bank in range(4)]
    # Open the west product stop and the four south waste drains.
    horizon_walls = {(x, y) for x, y in horizon_walls
                     if not (x in (104, 107, 110, 113) and y >= 78)
                     and not (x == 49 and 66 <= y <= 81)}
    return {"drop-board": drop_board(walls, blue, discharge_order),
            "horizon-walls": sorted(horizon_walls),
            "inverted-hopper": inverted_hopper(walls, discharge_order[0]),
            "column-walls": sorted(column_walls)}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("pdf", type=Path, help="local path to the original manuscript")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "factory-data",
                        help="destination or comparison directory (default: public/factory-data)")
    parser.add_argument("--check", action="store_true", help="verify the four existing JSON files byte-for-byte without writing")
    args = parser.parse_args()
    try:
        import pymupdf
    except ImportError:
        parser.exit(2, "PyMuPDF is required. Install it with: python -m pip install PyMuPDF==1.26.6\n")
    try:
        with pymupdf.open(args.pdf) as pdf:
            assets = build_assets(pdf)
        if not args.check:
            args.output.mkdir(parents=True, exist_ok=True)
        mismatches = []
        for name, data in assets.items():
            path = args.output / (name + ".json")
            encoded = json.dumps(data, separators=(",", ":")).encode("utf-8")
            if args.check:
                if not path.is_file() or path.read_bytes() != encoded:
                    mismatches.append(path.name)
            else:
                path.write_bytes(encoded)
        if mismatches:
            raise ValueError("Missing or different geometry files: " + ", ".join(mismatches))
    except (OSError, ValueError, RuntimeError) as error:
        parser.exit(1, f"Factory extraction failed: {error}\n")
    action = "Verified" if args.check else "Wrote"
    print(f"{action} {len(assets)} geometry files in {args.output}.")


if __name__ == "__main__":
    main()
