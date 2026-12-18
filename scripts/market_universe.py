"""FISAR coverage. Import public observations only, never substitute a different instrument."""

import csv
import io
import itertools
import json
import math
import re
import time
import zipfile
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

REGISTRY = json.loads(Path("frontend/src/workspace/markets/registry.json").read_bytes())
COMPANIES = {k: cik for k, _, _, _, cik in REGISTRY["companies"]}
FUNDS = {r[0] for r in REGISTRY["funds"]}
MATERIALS = {k: ref for k, _, _, _, ref in REGISTRY["commodities"]}
FUTURES = {k: s + "=F" for k, s in MATERIALS.items() if s.isupper()}
INTERVALS = {
    "listings": 6,
    "fundamentals": 24,
    "benchmarks": 24,
    "indicators": 24,
    "origins": 720,
    "cornProgress": 168,
}
NY = ZoneInfo("America/New_York")


def fetch(url, params=None):
    response = requests.get(
        url,
        params=params,
        headers={
            "User-Agent": "Mozilla/5.0"
            if "finance.yahoo.com/" in url
            else "NISAR market explorer (public market research)"
        },
        timeout=(6, 35),
    )
    response.raise_for_status()
    return response


def checked(rows):
    series = sorted(
        {
            d: round(float(v), 6)
            for d, v in rows
            if v is not None and math.isfinite(float(v))
        }.items()
    )
    if len(series) < 2:
        raise ValueError("Insufficient history")
    return [list(row) for row in series]


def listing(key):
    symbol = FUTURES.get(key, key)
    chart = fetch(
        "https://query1.finance.yahoo.com/v8/finance/chart/" + symbol,
        {"range": "5y", "interval": "1d", "events": "splits"},
    ).json()["chart"]["result"][0]
    meta = chart["meta"]
    if meta["symbol"] != symbol or meta["currency"] not in ("USD", "USX"):
        raise ValueError("Unexpected ticker or currency")
    series = checked(
        (datetime.fromtimestamp(ts, NY).date().isoformat(), value)
        for ts, value in zip(
            chart["timestamp"], chart["indicators"]["quote"][0]["close"], strict=True
        )
    )
    if len(series) < 20 or series[-1][1] <= 0:
        raise ValueError("Incomplete series")
    splits = [
        datetime.fromtimestamp(e["date"], NY).date().isoformat()
        for e in chart.get("events", {}).get("splits", {}).values()
    ]
    return {
        "rows": series,
        "splits": splits,
        "name": meta.get("shortName", symbol),
        "unit": meta["currency"],
        "exchange": meta.get("fullExchangeName"),
        "symbol": symbol,
    }


def batch(keys, load, delay):
    result = {}
    for key in keys:
        try:
            result[key] = load(key)
        except (ValueError, KeyError, TypeError, IndexError, OSError) as error:
            print("Retained", key, str(error)[:120], flush=True)
            if (
                isinstance(error, requests.HTTPError)
                and error.response.status_code == 429
            ):
                break
        time.sleep(delay)
    return result


def listings(today, cache):
    return batch([*FUTURES, *COMPANIES, *sorted(FUNDS)], listing, 0.5)


FORMS = {"10-K", "20-F", "40-F"}
FIELDS = {
    "revenue": [
        "Revenues",
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "RevenueFromContractWithCustomerIncludingAssessedTax",
        "SalesRevenueNet",
        "Revenue",
        "RevenueFromContractsWithCustomers",
    ],
    "income": ["NetIncomeLoss", "ProfitLossAttributableToOwnersOfParent", "ProfitLoss"],
    "eps": ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare"],
}


def annual_reports(doc):
    facts = {**doc["facts"].get("ifrs-full", {}), **doc["facts"].get("us-gaap", {})}
    reports = {}
    for field, names in FIELDS.items():
        for name in names:
            for unit, entries in facts.get(name, {}).get("units", {}).items():
                if not re.fullmatch(
                    "[A-Z]{3}" + ("/shares" if field == "eps" else ""), unit
                ):
                    continue
                for item in entries:
                    interim = item["form"] == "6-K" and item.get("fp") == "FY"
                    if (
                        (item["form"] not in FORMS and not interim)
                        or item.get("fp") not in (None, "FY")
                        or not item.get("start")
                    ):
                        continue
                    end = date.fromisoformat(item["end"])
                    if not 330 <= (end - date.fromisoformat(item["start"])).days <= 380:
                        continue
                    if not 0 < (date.fromisoformat(item["filed"]) - end).days <= 185:
                        continue  # exclude comparatives repeated in later years
                    if not math.isfinite(item["val"]):
                        continue
                    row = reports.setdefault(
                        item["accn"],
                        {
                            "end": item["end"],
                            "filed": item["filed"],
                            "currency": unit[:3],
                            "form": item["form"],
                            "accession": item["accn"],
                        },
                    )
                    if row["currency"] == unit[:3] and row["end"] == item["end"]:
                        # Some issuers tag only a segment or joint venture as Revenues.
                        # Keep the broader reported line. Never sum overlapping concepts.
                        if field == "revenue":
                            row[field] = max(row.get(field, item["val"]), item["val"])
                        elif field != "eps" or abs(item["val"]) < 100_000:
                            row.setdefault(field, item["val"])
    years = {}
    for row in reports.values():
        if row["form"] in FORMS or row["end"] not in years:
            years[row["end"]] = row
    return [years[k] for k in sorted(years)[-5:]]


def issuer(key):
    cik = COMPANIES[key]
    root = "https://data.sec.gov/"
    doc = fetch(f"{root}submissions/CIK{cik:010}.json").json()
    if key not in doc["tickers"]:
        raise ValueError(f"Issuer mismatch: {doc['name']} {doc['tickers']}")
    address = doc["addresses"]["business"]
    recent = doc["filings"]["recent"]
    filings = [
        [recent["filingDate"][i], form, recent["accessionNumber"][i]]
        for i, form in enumerate(recent["form"])
        if form in FORMS | {"8-K", "10-Q", "6-K", "DEF 14A"}
    ][:10]
    result = {
        "industry": doc["sicDescription"],
        "city": address.get("city") or "",
        "region": address.get("country")
        or address.get("stateOrCountryDescription")
        or "",
        "filings": filings,
    }
    time.sleep(0.27)
    try:
        facts = fetch(f"{root}api/xbrl/companyfacts/CIK{cik:010}.json").json()
        if int(facts["cik"]) == cik:
            result["annual"] = annual_reports(facts)
    except requests.HTTPError as error:
        if error.response.status_code != 404:
            raise
    return result


def fundamentals(today, cache):
    return batch([key for key in COMPANIES if COMPANIES[key]], issuer, 0.37)


def indicators(today, cache):
    from concurrent.futures import ThreadPoolExecutor

    def fred(entry):
        code = entry[0]
        try:
            body = requests.get(
                "https://fred.stlouisfed.org/graph/fredgraph.csv",
                params={"id": code},
                timeout=(8, 78),
            ).text
            values = checked(
                (d, v)
                for d, v in csv.reader(body.splitlines())
                if re.fullmatch(r"\d{4}-\d\d-\d\d", d) and v not in ("", ".")
            )
            return code, {"rows": values[-252:]}
        except (ValueError, OSError) as exc:
            print("Retained", code, str(exc)[:72], flush=True)
            return code, None

    with ThreadPoolExecutor(3) as pool:
        return {k: v for k, v in pool.map(fred, REGISTRY["indicators"]) if v}


WB = "https://www.worldbank.org/en/research/commodity-markets"
STATCAN = "https://www150.statcan.gc.ca/n1/tbl/csv/32100077-eng.zip"
CAMECO = "https://www.cameco.com/invest/markets/uranium-price"
EIA = "https://www.eia.gov/dnav/pet/hist_xls/W_EPOOXE_YOP_NUS_MBBLDw.xls"
MINERAL = {
    "graphite": ("graphite", r"Flake"),
    "cobalt": ("cobalt", r"U\.S\. spot, cathode\d*"),
    "rareEarths": ("rare-earths", r"Neodymium oxide, 99\.5% minimum"),
}
PINK_LABELS = {
    5: "Coal, Australian",
    8: "Natural gas, Europe",
    9: "Liquefied natural gas, Japan",
    55: "Rubber, TSR20",
    57: "Phosphate rock",
    58: "DAP",
    60: "Urea",
    61: "Potassium chloride",
    62: "Aluminum",
    63: "Iron ore",
    65: "Lead",
    66: "Tin",
    67: "Nickel",
    68: "Zinc",
}


def pink_sheet():
    from openpyxl import load_workbook

    url = re.search(
        r"https://thedocs\.worldbank\.org/en/doc/[\w-]+/related/CMO-Historical-Data-Monthly\.xlsx",
        fetch(WB).text,
    )[0]
    book = load_workbook(io.BytesIO(fetch(url).content), read_only=True, data_only=True)
    rows = list(book["Monthly Prices"].values)
    book.close()
    result = {}
    for key, ref in MATERIALS.items():
        if not ref.isnumeric():
            continue
        col = int(ref)
        if not str(rows[4][col]).strip().startswith(PINK_LABELS[col]):
            continue
        result[key] = {
            "rows": checked(
                (r[0].replace("M", "-") + "-01", r[col])
                for r in rows[6:]
                if re.fullmatch(r"\d{4}M\d\d", str(r[0]))
                and isinstance(r[col], (float, int))
            )[-120:],
            "source": "World Bank",
            "url": url,
            "period": "Monthly",
        }
    return result


def physical(key, today):
    if key == "canola":
        with zipfile.ZipFile(io.BytesIO(fetch(STATCAN).content)) as z:
            rows = csv.DictReader(
                io.TextIOWrapper(z.open("32100077.csv"), encoding="utf-8-sig")
            )
            values = checked(
                (r["REF_DATE"] + "-01", r["VALUE"])
                for r in rows
                if r["GEO"] == "Saskatchewan"
                and r["Farm products"].startswith("Canola")
                and r["UOM"] == "Dollars per metric tonne"
                and r["VALUE"]
            )
        return {
            "rows": values[-120:],
            "source": "Statistics Canada",
            "url": STATCAN,
            "period": "Monthly",
        }
    if key == "uranium":
        pairs = re.findall(
            r'field-monthly-date">(\d{4})/(\d\d)/\d\d\s*</td>\s*<td [^>]*field-spot-price">([\d.]+)',
            fetch(CAMECO).text,
        )
        values = checked(
            (year + "-" + month + "-01", value) for year, month, value in pairs
        )
        return {
            "rows": values[-120:],
            "source": "Cameco",
            "url": CAMECO,
            "period": "Monthly",
        }
    if key == "ethanol":
        import xlrd

        book = xlrd.open_workbook(file_contents=fetch(EIA).content)
        sheet = book.sheet_by_index(1)
        if "Production of Fuel Ethanol" not in sheet.cell_value(2, 1):
            raise ValueError("Unexpected facility series")
        values = checked(
            (
                xlrd.xldate_as_datetime(sheet.cell_value(i, 0), book.datemode)
                .date()
                .isoformat(),
                sheet.cell_value(i, 1),
            )
            for i in range(3, sheet.nrows)
        )
        return {"rows": values[-260:], "source": "EIA", "url": EIA, "period": "Weekly"}
    import pymupdf

    slug, row = MINERAL[key]
    for year in (today.year, today.year - 1):
        url = f"https://pubs.usgs.gov/periodicals/mcs{year}/mcs{year}-{slug}.pdf"
        try:
            with pymupdf.open(stream=fetch(url).content, filetype="pdf") as pdf:
                page = " ".join(pdf[0].get_text().split())
        except requests.HTTPError as error:
            if error.response.status_code == 404:
                continue
            raise
        if not re.search(" ".join(str(y) for y in range(year - 5, year)), page):
            raise ValueError("Unexpected annual columns")
        prices = (
            re.search(row + r"((?: [0-9,.]+){5})", page)[1].replace(",", "").split()
        )
        values = checked((f"{year - 5 + i}-01-01", v) for i, v in enumerate(prices))
        return {"rows": values, "source": "USGS", "url": url, "period": "Annual"}
    raise ValueError("Missing mineral summary")


def benchmarks(today, cache):
    result = batch(
        ["canola", "uranium", "ethanol", *MINERAL],
        lambda key: physical(key, today),
        0.25,
    )
    try:
        result.update(pink_sheet())
    except (OSError, ValueError, KeyError, TypeError, IndexError) as exc:
        print("World Bank retained", exc)
    return result


CROPS = {
    "56": "corn",
    "270": "canola",
    "836": "rubber",
    "867": "liveCattle",
    "1035": "hogs",
}
SPECIAL = {
    "aluminum": ["smelter", "aluminum", "Aluminum"],
    "iron": ["mine__crude_ore", "iron_ore", "Iron ore (crude ore)"],
    "urea": ["fixed_ammonia", "nitrogen", "Nitrogen"],
    "phosphate": ["mine", "phosphate_rock", "Phosphate rock"],
    "palladium": [
        "mine__palladium",
        "platinum_group_metals",
        "Platinum group metals (palladium)",
    ],
    "platinum": [
        "mine__platinum",
        "platinum_group_metals",
        "Platinum group metals (platinum)",
    ],
    "rareEarths": ["mine", "rare_earths", "Rare earths"],
}
METALS = [
    *[
        "gold",
        "silver",
        "cobalt",
        "graphite",
        "tin",
        "nickel",
        "lead",
        "zinc",
        "uranium",
        "potash",
    ],
    *SPECIAL,
]


def production(folder):
    import market_geography as geo
    from market_context import AREAS

    result = {}
    try:
        result.update(geo.collect("crops", folder, AREAS, CROPS))
    except (ValueError, OSError, zipfile.BadZipFile) as exc:
        print("FAO retained", exc)

    try:
        result.update(
            geo.collect("crops", folder, AREAS, {"1872": "lumber"}, forestry=True)
        )
    except (ValueError, OSError, zipfile.BadZipFile) as exc:
        print("Forestry retained", exc)

    def read(key):
        energy = key == "coal"
        kind, mineral, label = SPECIAL.get(key, ("mine", key, key.capitalize()))
        url = (
            "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv"
            if energy
            else geo.MINES.format(mineral).replace("type=mine", "type=" + kind)
        )
        path = geo.fetch("energy.csv" if energy else key + ".csv", url)
        years = {}
        with path.open(encoding="utf8") as f:
            rows = csv.DictReader(f)
            for row in rows:
                iso = row["iso_code" if energy else "Code"]
                year = int(row["year" if energy else "Year"])
                if iso == "OWID_WRL" or (energy and row["country"] == "World"):
                    iso = "WORLD"
                if year < 2024 or (iso != "WORLD" and iso not in AREAS):
                    continue
                val = row["coal_production" if energy else label + " production"]
                if val and float(val) > 0:
                    years.setdefault(year, {})[iso] = float(val)
        reading = geo.newest({key: years})[key]
        reading["url"] = (
            "https://github.com/owid/energy-data"
            if energy
            else url.replace("minerals.csv", "minerals")
        )
        return reading

    result.update(batch(["coal", *METALS], read, 0.15))
    return result


def origins(today, cache):
    from tempfile import TemporaryDirectory

    with TemporaryDirectory(dir=cache) as tmp:
        return production(Path(tmp))


def cornProgress(today, cache):
    from market_desk import harvest

    return harvest(today, cache, "Corn")


EXPECTED = {
    "fundamentals": {k for k, cik in COMPANIES.items() if cik},
    "listings": {*COMPANIES, *FUNDS, *FUTURES},
    "origins": {*CROPS.values(), "coal", "lumber", *METALS},
    "indicators": {r[0] for r in REGISTRY["indicators"]},
    "benchmarks": MATERIALS.keys() - FUTURES.keys(),
}


def observed(name, item):
    if name == "fundamentals":
        return max((r[0] for r in item["filings"]), default="")
    if name == "origins":
        return str(item["year"])
    return item["rows"][-1][0]


def prepare(name, key, item, previous):
    if name == "fundamentals":
        if previous.get("annual") and (
            not item.get("annual")
            or item["annual"][-1]["end"] < previous["annual"][-1]["end"]
        ):
            item["annual"] = previous["annual"]
    elif name == "origins":
        if item["values"]["WORLD"] <= 0 or len(item["values"]) < 6:
            raise ValueError("Incomplete production")
    else:
        rows = checked(item["rows"])
        if item["rows"] != rows or len(rows) < len(previous.get("rows", [])) * 0.8:
            raise ValueError("Incomplete observations")
        for day, _ in rows:
            date.fromisoformat(day)
        if name == "listings":
            unit = (
                "USX"
                if key in {"corn", "beanOil", "liveCattle", "feeders", "hogs"}
                else "USD"
            )
            if (
                item["symbol"] != FUTURES.get(key, key)
                or item["unit"] != unit
                or len(rows) < 20
            ):
                raise ValueError("Unexpected listing")
            # Historical valuations use the first completed month-end after filing.
            if key in COMPANIES:
                item["months"] = [
                    row
                    for row, nxt in itertools.pairwise(rows)
                    if row[0][:7] != nxt[0][:7]
                ]
            item["rows"] = rows[-260:]
    if previous and observed(name, item) < observed(name, previous):
        raise ValueError("Observation regressed")
    return item


def merge(name, incoming, prior, state):
    if name == "cornProgress":
        if prior and incoming[-1][0] < prior[-1][0]:
            raise ValueError("Earlier harvest report")
        state["through"] = incoming[-1][0]
        return incoming
    result = dict(prior or {})
    retained = EXPECTED[name].copy()
    for key in EXPECTED[name].intersection(incoming):
        try:
            result[key] = prepare(name, key, incoming[key], result.get(key, {}))
            retained.remove(key)
        except (KeyError, ValueError, IndexError, TypeError) as exc:
            print("Retaining", key, exc)
    if retained == EXPECTED[name]:
        raise ValueError("No valid updates")
    state["retained"] = sorted(retained)
    state["through"] = {k: observed(name, item) for k, item in result.items()}
    return result
