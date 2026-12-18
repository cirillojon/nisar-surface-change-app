"""Build the Markets production layer. Run from the repository root with a cache directory."""

import csv
import io
import json
import sys
import zipfile
from pathlib import Path

import requests

CACHE: Path
TARGET = Path("frontend/src/workspace/markets")
CROPS = {
    "156": "sugar",
    "656": "coffee",
    "661": "cocoa",
    "27": "rice",
    "15": "wheat",
    "236": "soybeans",
    "328": "cotton",
    "254": "palm",
}
MINES = "https://ourworldindata.org/grapher/minerals.csv?v=1&csvType=full&useColumnShortNames=false&mineral={}&metric=production&type=mine&measure=absolute"


def fetch(name, url):
    path = CACHE / name
    if not path.exists():
        with requests.get(url, timeout=90, stream=True) as response:
            response.raise_for_status()
            temp = path.with_suffix(".part")
            with temp.open("wb") as out:
                for chunk in response.iter_content(1024 * 256):
                    out.write(chunk)
            temp.replace(path)
    return path


def geometry(shape):
    polygons = (
        shape["coordinates"]
        if shape["type"] == "MultiPolygon"
        else [shape["coordinates"]]
    )
    return [
        [[[round(x, 3), round(y, 3)] for x, y in ring] for ring in poly]
        for poly in polygons
    ]


def write(name, data):
    (TARGET / name).write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )


def newest(rows):
    result = {}
    for slug, years in rows.items():
        # Wait for a world total and broad coverage before switching vintages.
        for year, values in sorted(years.items(), reverse=True):
            if (
                values.get("WORLD", 0) > 0
                and len(values) > 5
                and max(v for c, v in values.items() if c != "WORLD") <= values["WORLD"]
            ):
                result[slug] = {"year": year, "values": values}
                break
        if slug not in result:
            raise ValueError("No complete annual production: " + slug)
    return result


def collect(group, cache, areas, crops=CROPS, forestry=False):
    global CACHE
    CACHE = cache
    keys = {
        "crops": list(crops.values()),
        "energy": ["oil", "gas"],
        "minerals": ["copper", "lithium"],
    }[group]
    rows = {slug: {} for slug in keys}

    def add(slug, iso, year, value):
        if iso != "WORLD" and iso not in areas:
            return
        if value and float(value) > 0 and int(year) >= 2024:
            rows[slug].setdefault(int(year), {})[iso] = round(float(value), 4)

    if group == "crops":
        codes = {"001": "WORLD"}
        geo = fetch(
            "world.geojson",
            "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson",
        )
        for feature in json.loads(geo.read_bytes())["features"]:
            p = feature["properties"]
            codes[p["ISO_N3_EH"]] = p["ISO_A3_EH"]
        source = fetch(
            "forest.zip" if forestry else "faostat.zip",
            "https://bulks-faostat.fao.org/production/Forestry_E_All_Data_(Normalized).zip" if forestry else
            "https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip",
        )
        with zipfile.ZipFile(source) as z, z.open(z.namelist()[0]) as f:
            for row in csv.reader(
                io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace")
            ):
                if forestry:
                    row.insert(4, "")  # No CPC column in Forestry
                if (
                    row[9] >= "2024"
                    and row[7] == "Production"
                    and row[3] in crops
                    and row[11]
                ):
                    add(crops[row[3]], codes.get(row[1].strip("'")), row[9], row[11])
    if group == "minerals":
        for mineral in keys:
            with fetch(mineral + ".csv", MINES.format(mineral)).open(
                encoding="utf8"
            ) as f:
                for _, country, year, value in csv.reader(f):
                    if year.isdigit():
                        add(
                            mineral,
                            "WORLD" if country == "OWID_WRL" else country,
                            year,
                            value,
                        )
    if group == "energy":
        with fetch(
            "energy.csv",
            "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv",
        ).open(encoding="utf8") as f:
            for row in csv.DictReader(f):
                for slug in keys:
                    add(
                        slug,
                        "WORLD" if row["country"] == "World" else row["iso_code"],
                        row["year"],
                        row[slug + "_production"],
                    )
    return newest(rows)


if __name__ == "__main__":
    CACHE = Path(sys.argv[1])
    CACHE.mkdir(parents=True, exist_ok=True)
    TARGET.mkdir(parents=True, exist_ok=True)
    world = fetch(
        "world.geojson",
        "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson",
    )
    areas = {}
    boundaries = {}
    codes = {"001": "WORLD"}
    for feature in json.loads(world.read_bytes())["features"]:
        p = feature["properties"]
        code = p["ISO_A3_EH"]
        if code in ("-99", "ATA"):
            continue
        codes[p["ISO_N3_EH"]] = code
        areas[code] = {
            "name": "United States" if code == "USA" else p["NAME_LONG"],
            "center": [round(p["LABEL_X"], 2), round(p["LABEL_Y"], 2)],
        }
        boundaries[code] = geometry(feature["geometry"])

    records = {
        k: r
        for group in ("crops", "minerals", "energy")
        for k, r in collect(group, CACHE, areas).items()
    }
    write(
        "production.json",
        {
            "areas": areas,
            "series": {k: r["values"] for k, r in records.items()},
            "years": {k: r["year"] for k, r in records.items()},
        },
    )
    write("boundaries.json", boundaries)
