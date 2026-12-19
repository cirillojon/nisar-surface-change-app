"""Rebuild compact public-data snapshots for Markets. Run from the repo root.
python scripts/market_context.py CACHE trade ...  (use a fresh cache to update)
Build-only dependencies: requests, pandas, pymupdf, pillow.
"""

import csv
import json
import math
import statistics
import sys
import time
import zipfile
from datetime import date, timedelta
from pathlib import Path

import requests

ROOT = Path("frontend/src/workspace/markets")
CACHE: Path
AREAS = json.loads((ROOT / "production.json").read_bytes())["areas"]
AS_OF = date(2026, 12, 16)
DEST = ROOT
TRADE_YEAR = 2024


def fetch(name, url, params=None):
    f = CACHE / name
    if not f.exists():
        for retry in range(3):
            r = requests.get(url, params=params, timeout=80)
            if r.ok:
                if not r.content or r.content.startswith(b'{"error"'):
                    raise ValueError(r.text[:200])
                f.write_bytes(r.content)
                break
            if r.status_code != 429 and r.status_code < 500:
                break
            time.sleep(5 * (retry + 1))
        r.raise_for_status()
    return f


def write(name, data):
    (DEST / (name + ".json")).write_text(
        json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        + "\n",
        encoding="utf8",
    )


HS = {
    "sugar": ["1701", "Cane & beet sugar"],
    "coffee": ["0901", "Coffee"],
    "cocoa": ["1801", "Cocoa beans"],
    "wheat": ["1001", "Wheat & meslin"],
    "rice": ["1006", "Rice"],
    "soybeans": ["1201", "Soybeans"],
    "palm": ["1511", "Palm oil"],
    "cotton": ["5201", "Raw cotton"],
    "oil": ["2709", "Crude petroleum"],
    "gas": ["271111", "Liquefied natural gas"],
    "copper": ["2603", "Copper ore & concentrates"],
    "lithium": ["283691", "Lithium carbonate"],
}


def trade(completed=None, save_progress=None):
    # Imports reported by the buyer, including estimated weights. Never infer a route.
    reporters = json.loads(
        fetch(
            "reporters",
            "https://comtradeapi.un.org/files/v1/app/reference/Reporters.json",
        ).read_bytes()
    )["results"]
    codes = {r["id"]: r["reporterCodeIsoAlpha3"] for r in reporters if not r["isGroup"]}
    result = dict(completed or {})
    for slug, (hs, label) in HS.items():
        if slug in result:
            continue

        def rows(flow, partner, hs=hs):
            f = fetch(
                f"{hs}-{flow}-{partner}.json",
                "https://comtradeapi.un.org/public/v1/preview/C/A/HS",
                {
                    "period": TRADE_YEAR,
                    "cmdCode": hs,
                    "flowCode": flow,
                    "partnerCode": partner,
                    "partner2Code": 0,
                    "customsCode": "C00",
                    "motCode": 0,
                    "maxRecords": 500,
                },
            )
            parsed = json.loads(f.read_bytes())["data"]
            assert 0 < len(parsed) < 500
            table = {}
            for r in parsed:
                code = codes.get(r["reporterCode"])
                if not code or not r["primaryValue"]:
                    continue
                assert (
                    r["period"] == str(TRADE_YEAR)
                    and r["cmdCode"] == hs
                    and r["flowCode"] == flow
                )
                assert code not in table and r["partnerCode"] == partner
                table[code] = (
                    r["primaryValue"],
                    r["netWgt"],
                    r["reporterCode"],
                    r["isNetWgtEstimated"],
                )
            return table

        x = rows("X", 0)
        imports = rows("M", 0)
        order = sorted((c for c in x if c in AREAS), key=lambda c: -x[c][0])
        exports = {c: round(x[c][0]) for c in order if x[c][0] >= 1}
        buyers = {}
        for origin in order[:6]:
            match = rows("M", x[origin][2])
            pairs = {}
            for c, (val, kg, _, estimated) in match.items():
                if c not in AREAS or c not in imports or c == origin:
                    continue
                total = imports[c][0]
                if val <= total and val >= 1:
                    pairs[c] = [
                        round(val),
                        round(100 * val / total, 3),
                        round(kg / 1000, 1) if kg else None,
                        int(estimated),
                    ]
            buyers[origin] = pairs
        print(slug, len(exports), {c: len(b) for c, b in buyers.items()}, flush=True)
        result[slug] = {
            "year": TRADE_YEAR,
            "hs": hs,
            "product": label,
            "exports": exports,
            "total": round(sum(v[0] for v in x.values())),
            "reporters": len(x),
            "buyers": buyers,
        }
        if save_progress is not None and len(buyers) == 6 and all(buyers.values()):
            save_progress(slug, result[slug])
    write("trade", result)


SITES = [
    ["Ribeirão Preto", "BRA", -21.17, -47.81, "sugar"],
    ["Pune", "IND", 18.52, 73.86, "sugar"],
    ["Khon Kaen", "THA", 16.44, 102.84, "sugar"],
    ["Guaxupé", "BRA", -21.3, -46.71, "coffee"],
    ["Buôn Ma Thuột", "VNM", 12.67, 108.04, "coffee"],
    ["Manizales", "COL", 5.07, -75.52, "coffee"],
    ["Daloa", "CIV", 6.88, -6.45, "cocoa"],
    ["Kumasi", "GHA", 6.69, -1.63, "cocoa"],
    ["Ilhéus", "BRA", -14.79, -39.05, "cocoa"],
    ["Cần Thơ", "VNM", 10.04, 105.79, "rice"],
    ["Stuttgart, Arkansas", "USA", 34.5, -91.55, "rice"],
    ["Suphan Buri", "THA", 14.47, 100.12, "rice"],
    ["Multan", "PAK", 30.2, 71.47, "cotton"],
    ["Lubbock", "USA", 33.58, -101.85, "cotton"],
    ["Rondonópolis", "BRA", -16.47, -54.64, "cotton soybeans"],
    ["Hutchinson, Kansas", "USA", 38.06, -97.93, "wheat"],
    ["Wagga Wagga", "AUS", -35.11, 147.36, "wheat"],
    ["Ludhiana", "IND", 30.9, 75.85, "wheat rice"],
    ["Sorriso", "BRA", -12.54, -55.71, "soybeans"],
    ["Ames, Iowa", "USA", 42.03, -93.62, "soybeans"],
    ["Rosario", "ARG", -32.96, -60.64, "soybeans wheat"],
    ["Sandakan", "MYS", 5.84, 118.1, "palm"],
    ["Pekanbaru", "IDN", 0.51, 101.45, "palm"],
    ["Medan", "IDN", 3.59, 98.67, "palm"],
]
WEATHER = "https://archive-api.open-meteo.com/v1/archive"


def weather(archive=None):
    from PIL import Image

    end = AS_OF - timedelta(days=6)
    start = end - timedelta(days=29)
    available = AS_OF - timedelta(days=14)
    drought = available.replace(
        day=1 if available.day <= 10 else 11 if available.day <= 20 else 21
    )
    # The 10-day GDO agricultural drought layer supplies categorical flags, not losses.
    im = Image.open(
        fetch(
            "dr1",
            "https://drought.emergency.copernicus.eu/api/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=rdria&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=1800&HEIGHT=900&FORMAT=image/png&TRANSPARENT=true&TIME="
            + str(drought),
        )
    ).convert("RGBA")
    active = []
    with fetch(
        "fw",
        "https://firms.modaps.eosdis.nasa.gov/data/active_fire/viirs/noaa20/csv/J1_VIIRS_C2_Global_7d.csv",
    ).open() as f:
        for row in csv.DictReader(f):
            if row["confidence"] in ("nominal", "high"):
                active.append(
                    (float(row["latitude"]), float(row["longitude"]), row["acq_date"])
                )
    firestart, fireend = min(a[2] for a in active), max(a[2] for a in active)
    if not AS_OF - timedelta(days=7) <= date.fromisoformat(fireend) <= AS_OF:
        raise ValueError("FIRMS feed is outside its rolling window")
    if not im.getbbox():
        raise ValueError("Missing drought raster")
    points = []
    for name, code, lat, lon, goods in SITES:
        assert code in AREAS
        path = (archive or CACHE) / f"era5-{lat}-{lon}.json"
        first = start - timedelta(days=3660)
        old = json.loads(path.read_bytes()) if path.exists() else {}
        if old and (old["time"][0] > str(first) or old["time"][-1] > str(end)):
            old = {}
        since = (
            date.fromisoformat(old["time"][-1]) + timedelta(days=1) if old else first
        )
        daily = old
        if since <= end:
            if not old:
                time.sleep(6)
            f = fetch(
                "era-" + str(lat) + ".json",
                WEATHER,
                {
                    "latitude": lat,
                    "longitude": lon,
                    "start_date": str(since),
                    "end_date": str(end),
                    "daily": "precipitation_sum,temperature_2m_mean",
                    "models": "era5",
                },
            )
            new = json.loads(f.read_bytes())["daily"]
            if (
                new["time"][-1] != str(end)
                or new["time"][0] != str(since)
                or any(None in v for v in new.values())
            ):
                raise ValueError("Incomplete ERA5 weather data")
            daily = {k: (old.get(k, []) + v)[-3690:] for k, v in new.items()}
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(daily))
            tmp.replace(path)
        years = []
        for y in range(start.year - 10, start.year + 1):
            i = daily["time"].index(
                str(date(y, start.month, 1) + timedelta(days=start.day - 1))
            )
            temp = daily["temperature_2m_mean"][i : i + 30]
            rain = daily["precipitation_sum"][i : i + 30]
            assert len(rain) == 30 and len(temp) == 30
            years.append((sum(rain), statistics.mean(temp)))
        recent = years.pop()
        norm = list(map(statistics.mean, zip(*years)))
        near = sum(
            (lat - x) ** 2 + ((lon - y) * math.cos(math.radians(lat))) ** 2
            <= (50 / 111.195) ** 2
            for x, y, _ in active
        )
        rgba = im.getpixel((int((lon + 180) * 5), int((90 - lat) * 5)))
        risk = {0: "High", 205: "Medium", 255: "Low"}[rgba[1]] if rgba[3] else None
        points.append(
            {
                "name": name,
                "code": code,
                "lat": lat,
                "lon": lon,
                "goods": goods.split(),
                "fires": near,
                "drought": risk,
                "rain": round(recent[0], 1),
                "temp": round(recent[1], 1),
                "usualRain": round(norm[0], 1),
                "usualTemp": round(norm[1], 1),
            }
        )
        print(name, recent, near, risk, flush=True)
    write(
        "conditions",
        {
            "points": points,
            "start": str(start),
            "end": str(end),
            "firestart": firestart,
            "fireend": fireend,
            "drought": str(drought),
        },
    )


def logistics():
    metadata = fetch(
        "pp",
        "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/PortWatch_ports_database/FeatureServer/0/query?where=1%3D1&outFields=portid,portname,lat,lon,ISO3&returnGeometry=false&f=json",
    )
    ports = {
        a["attributes"]["portid"]: a["attributes"]
        for a in json.loads(metadata.read_bytes())["features"]
    }
    rows = []
    for key, goods in {
        "4": "cocoa coffee",
        "56": "copper lithium",
        "102": "gas oil palm",
        "275": "oil",
        "309": "palm",
        "481": "oil gas",
        "505": "rice",
        "514": "palm coffee",
        "812": "wheat rice soybeans",
        "816": "wheat",
        "885": "sugar soybeans wheat",
        "955": "lithium",
        "1045": "copper coffee",
        "1104": "soybeans rice wheat",
        "1160": "sugar soybeans coffee cotton oil",
        "1170": "cotton",
        "1197": "rice sugar",
        "1350": "wheat",
    }.items():
        pid = "port" + key
        port = ports[pid]
        f = fetch(
            pid,
            "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Ports_Data/FeatureServer/0/query",
            {
                "where": f"portid='{pid}' AND year>={AS_OF.year - 1}",
                "outFields": "*",
                "returnGeometry": "false",
                "f": "json",
            },
        )
        measures = sorted(
            (
                a["attributes"]
                for a in json.loads(f.read_bytes())["features"]
                if a["attributes"]["date"] <= str(AS_OF - timedelta(days=3))
            ),
            key=lambda r: r["date"],
        )[-84:]
        assert len(measures) == 84 and date.fromisoformat(
            measures[0]["date"]
        ) + timedelta(days=83) == date.fromisoformat(measures[-1]["date"])
        assert all(r["portid"] == pid for r in measures)
        weekly = [
            sum(m["export"] for m in measures[i : i + 7]) for i in range(0, 84, 7)
        ]
        assert sum(weekly[:-2]) > 0 and port["ISO3"] in AREAS
        rows.append(
            {
                "key": pid,
                "name": port["portname"],
                "code": port["ISO3"],
                "lat": round(port["lat"], 4),
                "lon": round(port["lon"], 4),
                "goods": goods.split(),
                "end": measures[-1]["date"],
                "weekly": weekly,
                "calls": sum(r["portcalls"] for r in measures[-14:]),
            }
        )
        print(
            pid,
            port["portname"],
            round(500 * sum(weekly[-2:]) / sum(weekly[:-2]) - 100, 1),
        )
    write("ports", rows)


def physical():
    import re

    import pymupdf

    urls = [
        "https://www.gov.br/agricultura/pt-br/assuntos/sustentabilidade/agroenergia/acompanhamento-da-producao-sucroalcooleira/2025-2026-1/Acompanhamentodaproduo2526_160925.PDF",
        "https://www.gov.br/agricultura/pt-br/assuntos/sustentabilidade/agroenergia/acompanhamento-da-producao-sucroalcooleira/2025-2026-1/Acompanhamentodaproduo2526_011025.PDF",
        "https://www.gov.br/agricultura/pt-br/assuntos/sustentabilidade/agroenergia/acompanhamento-da-producao-sucroalcooleira/arquivos-2026-2027/Acompanhamentodaproduo2627_150926.pdf",
        "https://www.gov.br/agricultura/pt-br/assuntos/sustentabilidade/agroenergia/acompanhamento-da-producao-sucroalcooleira/arquivos-2026-2027/Acompanhamentodaproduo2627_011026.PDF",
    ]
    totals = []
    for i, url in enumerate(urls):
        with pymupdf.open(fetch(f"mill{i}.pdf", url)) as pdf:
            text = pdf[0 if i < 2 else 1].get_text().split("Centro-Sul")[-1]
        rows = re.findall(
            r"(?m)^(ES|GO|MG|MS|MT|PR|RJ|RS|SP|Tot\.)\s+([\d.]+)\s+([\d.]+)", text
        )
        totals.append(
            {
                state: (int(c.replace(".", "")), int(s.replace(".", "")))
                for state, c, s in rows
            }
        )
    values = {
        key: [
            [totals[i + 1][key][j] - totals[i][key][j] for j in (0, 1)] for i in (0, 2)
        ]
        for key in totals[0]
    }
    assert values["Tot."] == [[39804900, 3042670], [38638124, 2861588]]
    values["Other"] = [
        [v - values["SP"][i][j] for j, v in enumerate(year)]
        for i, year in enumerate(values["Tot."])
    ]
    write("mills", {"values": values, "urls": urls})


PSD = {
    "sugar": "Sugar, Centrifugal",
    "rice": "Rice, Milled",
    "wheat": "Wheat",
    "cotton": "Cotton",
    "palm": "Oil, Palm",
    "soybeans": "Oilseed, Soybean",
    "coffee": "Coffee, Green",
}


def countries():
    with fetch(
        "countries",
        "https://raw.githubusercontent.com/datasets/country-codes/master/data/country-codes.csv",
    ).open(encoding="utf-8-sig") as f:
        return {
            r["ISO3166-1-Alpha-3"]: r
            for r in csv.DictReader(f)
            if r["ISO3166-1-Alpha-3"] in AREAS
        }


def supply():
    import pandas as pd

    lookup = {r["FIPS"]: k for k, r in countries().items() if r["FIPS"]}
    # Filter in chunks so a full global PSD release fits beside the live API.
    chunks = pd.read_csv(
        fetch(
            "psd", "https://apps.fas.usda.gov/psdonline/downloads/psd_alldata_csv.zip"
        ),
        compression="zip",
        encoding="latin1",
        usecols=[1, 2, 3, 4, 5, 6, 8, 11],
        chunksize=50000,
    )
    data = pd.concat(
        chunk[(chunk.Market_Year >= AS_OF.year - 3) & chunk.Commodity_Description.isin(PSD.values())]
        for chunk in chunks
    )
    result = {}
    for key, name in PSD.items():
        current = data[data.Commodity_Description == name]
        use = {"sugar": "Human Dom. Consumption", "cotton": "Domestic Use"}.get(
            key, "Domestic Consumption"
        )
        fields = ["Production", "Exports", "Imports", "Ending Stocks", use]
        result[key] = []
        latest = int(current.Market_Year.max())
        for year in (latest - 1, latest):
            part = current[current.Market_Year == year]
            table = part.pivot(
                index=["Country_Code", "Country_Name"],
                columns="Attribute_Description",
                values="Value",
            )[fields]
            assert not table.isna().any().any()
            values = table.astype(int)
            world = values.sum().tolist()
            mapped = {}
            for (fips, country), row in values.iterrows():
                code = lookup.get(fips)
                if code and (row != 0).any():
                    mapped[code] = row.tolist()
                if year == latest and (
                    row.iloc[0] > world[0] * 0.04 or row.iloc[1] > world[1] * 0.04
                ):
                    print(key, country, code, row.iloc[:2].tolist())
            edition = (
                part[["Calendar_Year", "Month"]]
                .dropna()
                .sort_values(["Calendar_Year", "Month"])
                .iloc[-1]
            )
            result[key].append(
                {
                    "world": world,
                    "areas": mapped,
                    "year": year,
                    "published_year": int(edition.Calendar_Year),
                    "month": int(edition.Month),
                }
            )
    write("supply", result)


def world_bank(indicator):
    import pandas as pd

    file = fetch(
        indicator + ".zip",
        f"https://api.worldbank.org/v2/en/indicator/{indicator}?downloadformat=csv",
    )
    with zipfile.ZipFile(file) as z:
        return pd.read_csv(
            z.open(next(x for x in z.namelist() if x.startswith("API_"))),
            skiprows=4,
        )


def nominal_gdp():
    # Rank countries in one common year, skipping partial releases.
    df = world_bank("NY.GDP.MKTP.CD").set_index("Country Code")
    for year in map(str, range(AS_OF.year, AS_OF.year - 4, -1)):
        if year not in df:
            continue
        values = df[year].reindex(list(AREAS)).dropna()
        if len(values) >= len(AREAS) * 0.85:
            return {"year": year, "values": {k: round(v) for k, v in values.items()}}
    raise ValueError("Incomplete nominal GDP coverage")


def economics():
    import pandas as pd

    result = {}
    for metric, zipname in [("gdp", "NY.GDP.MKTP.KD.ZG"), ("cpi", "FP.CPI.TOTL.ZG")]:
        df = world_bank(zipname)
        for _, r in df.iterrows():
            if r["Country Code"] not in AREAS:
                continue
            for year in map(str, range(AS_OF.year, AS_OF.year - 4, -1)):
                if year in df and not pd.isna(r[year]):
                    result.setdefault(r["Country Code"], {})[metric] = [
                        year,
                        round(r[year], 2),
                    ]
                    break
    rates = json.loads(
        fetch(
            "brl",
            f"https://api.frankfurter.dev/v1/{AS_OF - timedelta(days=378)}..{AS_OF}?base=USD",
        ).read_bytes()
    )["rates"]
    end = max(rates)
    start = max(d for d in rates if d <= str(int(end[:4]) - 1) + end[4:])
    for code, r in countries().items():
        cur = r["ISO4217-currency_alphabetic_code"].split(",")[0]
        if cur in rates[end] and cur in rates[start]:
            result.setdefault(code, {})["fx"] = [
                cur,
                rates[end][cur],
                rates[start][cur],
            ]
    assert end <= AS_OF.isoformat()
    write(
        "economics",
        {"areas": result, "start": start, "end": end, "gdpUsd": nominal_gdp()},
    )


def positioning():
    import pandas as pd

    labels = {
        "wheat": "WHEAT-SRW",
        "soybeans": "SOYBEANS",
        "cotton": "COTTON NO. 2",
        "gas": "HENRY HUB",
        "rice": "ROUGH RICE",
        "cocoa": "COCOA",
        "sugar": "SUGAR NO. 11",
        "coffee": "COFFEE C",
        "copper": "COPPER- #1",
    }
    fields = [
        "Market_and_Exchange_Names",
        "Report_Date_as_YYYY-MM-DD",
        "Open_Interest_All",
        "M_Money_Positions_Long_All",
        "M_Money_Positions_Short_All",
    ]
    data = []
    for year in range(2024, AS_OF.year + 1):
        f = fetch(
            "cot" + ("" if year == AS_OF.year else str(year)[-2:]),
            f"https://www.cftc.gov/files/dea/history/fut_disagg_txt_{year}.zip",
        )
        data.append(
            pd.read_csv(f, compression="zip", encoding="latin1", usecols=fields)[fields]
        )
    df = pd.concat(data).sort_values(fields[1])
    result = {}
    for key, name in labels.items():
        tab = df[
            (df[fields[0]].str.split(" - ").str[0].str.strip() == name)
            & (df[fields[1]] <= AS_OF.isoformat())
        ]
        print(name, len(tab))
        assert tab[fields[1]].is_unique and len(tab) > 100
        net = tab[fields[3]] - tab[fields[4]]
        ratio = net / tab[fields[2]]
        result[key] = {
            "day": tab.iloc[-1, 1],
            "prev": tab.iloc[-2, 1],
            "net": int(net.iloc[-1]),
            "change": int(net.iloc[-1] - net.iloc[-2]),
            "oi": int(tab.iloc[-1, 2]),
            "percentile": round(100 * (ratio <= ratio.iloc[-1]).mean()),
            "count": len(tab),
            "weekly": net.iloc[-12:].astype(int).tolist(),
        }
    write("positioning", result)


def seasons():
    # FAO provides selected countries only. The Lesotho query returned no usable calendar.
    url = "https://api-cropcalendar.apps.fao.org/api/v1/"
    keys = {
        "coffee": "0105",
        "cocoa": "0102",
        "palm": "0243",
        "cotton": "0115",
        "rice": "0303",
        "soybeans": "0327",
        "sugar": "0334",
        "wheat": "0372",
    }
    by_crop = {v: k for k, v in keys.items()}
    codes = {row["ISO3166-1-Alpha-2"]: key for key, row in countries().items()}
    areas = json.loads(
        fetch("faocountries", url + "countries?language=en").read_bytes()
    )
    ids = [r["id"] for r in areas]
    rows = {}
    for start in range(0, len(ids), 5):
        group = ids[start : start + 5]
        batches = (
            [(str(start), group)]
            if "LS" not in group
            else [(c, [c]) for c in group if c != "LS"]
        )
        for key, selection in batches:
            f = fetch(
                "cal-" + key,
                url + "cropCalendar",
                {
                    "countries": ",".join(selection),
                    "crops": ",".join(keys.values()),
                    "language": "en",
                },
            )
            for r in json.loads(f.read_bytes()):
                code = codes.get(r["id_country"])
                if not code:
                    continue
                crop = by_crop[r["crop"]["id"]]
                for season in r["sessions"]:
                    if season.get("all_year") != "no":
                        continue
                    bounds = [
                        season[k]
                        for k in (
                            "early_sowing",
                            "later_sowing",
                            "early_harvest",
                            "late_harvest",
                        )
                    ]
                    if not all(b.get("month") and b.get("day") for b in bounds):
                        continue
                    try:
                        days = [
                            date(2000, int(b["month"]), int(b["day"])).isoformat()[5:]
                            for b in bounds
                        ]
                    except ValueError:
                        continue
                    item = [r["aez"]["name"], *days, r["lastUpdated"]]
                    values = rows.setdefault(crop, {}).setdefault(code, [])
                    if item not in values:
                        values.append(item)
    print("FAO coverage", {k: len(v) for k, v in rows.items()})
    write("seasons", rows)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python scripts/market_context.py CACHE [STAGE ...]")
    CACHE = Path(sys.argv[1])
    CACHE.mkdir(exist_ok=True, parents=True)
    stages = {
        f.__name__: f
        for f in (
            supply,
            trade,
            logistics,
            physical,
            weather,
            seasons,
            economics,
            positioning,
        )
    }
    for stage in sys.argv[2:] or list(stages):
        stages[stage]()
