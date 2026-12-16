"""Build the Markets production layer. Run from the repository root with a cache directory."""
import csv
import io
import json
from pathlib import Path
import sys
import zipfile

import requests

CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)
TARGET = Path("frontend/src/workspace/markets")
TARGET.mkdir(parents=True, exist_ok=True)
CROPS = {"156": "sugar", "656": "coffee", "661": "cocoa", "27": "rice", "15": "wheat",
         "236": "soybeans", "328": "cotton", "254": "palm"}
MINES = "https://ourworldindata.org/grapher/minerals.csv?v=1&csvType=full&useColumnShortNames=false&mineral={}&metric=production&type=mine&measure=absolute"


def fetch(name, url):
    path = CACHE / name
    if not path.exists():
        response = requests.get(url, timeout=90)
        response.raise_for_status()
        path.write_bytes(response.content)
    return path


def geometry(shape):
    polygons = shape["coordinates"] if shape["type"] == "MultiPolygon" else [shape["coordinates"]]
    return [[[[round(x, 3), round(y, 3)] for x, y in ring] for ring in poly] for poly in polygons]


def write(name, data):
    (TARGET / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")


world = fetch("world.geojson", "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson")
areas = {}
boundaries = {}
codes = {"001": "WORLD"}
for feature in json.loads(world.read_bytes())["features"]:
    p = feature["properties"]
    code = p["ISO_A3_EH"]
    if code in ("-99", "ATA"):
        continue
    codes[p["ISO_N3_EH"]] = code
    areas[code] = {"name": "United States" if code == "USA" else p["NAME_LONG"],
                   "center": [round(p["LABEL_X"], 2), round(p["LABEL_Y"], 2)]}
    boundaries[code] = geometry(feature["geometry"])

series = {slug: {} for slug in [*CROPS.values(), "oil", "gas", "copper", "lithium"]}
source = fetch("faostat.zip", "https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip")
with zipfile.ZipFile(source) as z, z.open(z.namelist()[0]) as f:
    for row in csv.reader(io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace")):
        if row[9] != "2024" or row[7] != "Production" or row[3] not in CROPS or not row[11]:
            continue
        iso = codes.get(row[1].strip("'"))
        if iso and float(row[11]) > 0:
            series[CROPS[row[3]]][iso] = round(float(row[11]), 2)

for mineral in ["copper", "lithium"]:
    with fetch(mineral+".csv", MINES.format(mineral)).open(encoding="utf8") as f:
        for _, country, year, value in csv.reader(f):
            if year == "2025" and (country in areas or country == "OWID_WRL") and float(value)>0:
                series[mineral]["WORLD" if country == "OWID_WRL" else country] = float(value)
with fetch("energy.csv", "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv").open(encoding="utf8") as f:
    for row in csv.DictReader(f):
        iso = "OWID_WRL" if row["country"] == "World" else row["iso_code"]
        if row["year"] != "2024" or iso not in areas and iso != "OWID_WRL":
            continue
        for slug in ["oil", "gas"]:
            value = float(row[slug+"_production"] or 0)
            if value > 0:
                series[slug]["WORLD" if iso == "OWID_WRL" else iso] = value
for slug, values in series.items():
    print(slug, len(values), sorted(values.items(), key=lambda x:-x[1])[:4])
    assert values.get("WORLD") and len(values)>5
write("production.json", {"areas":areas,"series":series})
write("boundaries.json", boundaries)
