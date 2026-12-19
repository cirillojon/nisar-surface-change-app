"""Point-in-time observations for Markets. No user queries or watchlists leave the browser."""

import csv
import io
import json
import math
import re
import time
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import requests
from market_feeds import gather, get, require

INTERVALS = {
    "strips": 6,
    "securities": 6,
    "volatility": 12,
    "filings": 6,
    "macro": 24,
    "sales": 24,
    "freight": 24,
    "corridor": 24,
    "inspections": 24,
    "brazil": 168,
    "river": 1,
    "refining": 24,
    "grid": 24,
    "generation": 168,
    "headlines": 1,
    "policy": 24,
    "gdelt": 1,
    "holdings": 24,
    "harvest": 168,
}

# Static allowlist. Prices are daily observations, not an executable bid/offer.
SYMBOLS = {
    "BHP": 811809,
    "RIO": 863064,
    "FCX": 831259,
    "ALB": 915913,
    "ADM": 7084,
    "BG": 1996862,
    "DE": 315189,
    "XOM": 2115436,
    "CVX": 93410,
    "OXY": 797468,
    "LNG": 3570,
    "EQNR": 1140625,
    "CEG": 1868275,
    "MSFT": 789019,
    "NVDA": 1045810,
    "TSM": 1046179,
    "INTC": 50863,
    "BRK-B": 1067983,
}
CONTRACTS = {
    "soybeans": ("ZS", "CBT", "FHKNQUX"),
    "wheat": ("ZW", "CBT", "HKNUZ"),
    "rice": ("ZR", "CBT", "FHKNUX"),
    "gas": ("NG", "NYM", "FGHJKMNQUVXZ"),
    "oil": ("BZ", "NYM", "FGHJKMNQUVXZ"),
    "copper": ("HG", "CMX", "HKNUZ"),
    "coffee": ("KC", "NYB", "HKNUZ"),
    "sugar": ("SB", "NYB", "HKNV"),
    "cotton": ("CT", "NYB", "HKNVZ"),
    "cocoa": ("CC", "NYB", "HKNUZ"),
}
MONTHS = "FGHJKMNQUVXZ"


def quotes(symbol, period):
    res = requests.get(
        "https://query1.finance.yahoo.com/v8/finance/chart/" + symbol,
        params={"range": period, "interval": "1d"},
        timeout=(5, 14),
        headers={"User-Agent": "Mozilla/5.0"},
    )
    res.raise_for_status()
    item = res.json()["chart"]["result"][0]
    meta = item["meta"]
    require(meta["symbol"] == symbol, "unexpected contract")
    zone = ZoneInfo("America/New_York")
    prices = {}
    for stamp, value in zip(item["timestamp"], item["indicators"]["quote"][0]["close"]):
        if value is not None and math.isfinite(value) and value > 0:
            prices[datetime.fromtimestamp(stamp, zone).date().isoformat()] = round(
                value, 5
            )
    require(len(prices) >= 2, "insufficient observations")
    return [list(pair) for pair in sorted(prices.items())]


def maturities(today, key):
    symbol, venue, cycle = CONTRACTS[key]
    result = []
    # Begin in the next delivery month. Brent trading ends earlier.
    for offset in range(2 if key == "oil" else 1, 22):
        year, month = divmod(today.month - 1 + offset, 12)
        year += today.year
        letter = MONTHS[month]
        if letter in cycle:
            result.append(
                (f"{year}-{month + 1:02}", f"{symbol}{letter}{year % 100:02}.{venue}")
            )
    return result[:5]


def crush(beans, meal, oil):
    # CBOT convention: 44 lb meal per 2,000-lb short ton, 11 lb oil.
    # Oil and beans are quoted in cents. Never combine different sessions.
    m, o = dict(meal), dict(oil)
    return [
        [d, round(m[d] * 0.022 + o[d] * 0.11 - v / 100, 4), v, m[d], o[d]]
        for d, v in beans
        if d in m and d in o
    ]


def strips(today, cache):
    result = {}
    for key in CONTRACTS:
        legs = []
        for month, symbol in maturities(today, key):
            try:
                prices = quotes(symbol, "1mo")
                if (today - date.fromisoformat(prices[-1][0])).days <= 8:
                    legs.append((month, symbol, prices))
            except (
                requests.RequestException,
                ValueError,
                KeyError,
                IndexError,
                TypeError,
            ) as e:
                print("No contract", symbol, e, flush=True)
                if isinstance(e, requests.HTTPError) and e.response.status_code == 429:
                    raise
            time.sleep(0.32)
        if len(legs) < 2:
            continue
        # Prefer the most recent session with at least two comparable legs.
        counts = defaultdict(int)
        for _, _, prices in legs:
            for day, _ in prices:
                counts[day] += 1
        day = max((d for d, n in counts.items() if n >= 2), default=None)
        if not day or (today - date.fromisoformat(day)).days > 8:
            continue
        curve = [
            [month, symbol, dict(p)[day]] for month, symbol, p in legs if day in dict(p)
        ]
        row = {"day": day, "curve": curve}
        if key == "soybeans":
            month, symbol, prices = next(leg for leg in legs if leg[0] == curve[0][0])
            meal = quotes("ZM" + symbol[2:], "1mo")
            oil = quotes("ZL" + symbol[2:], "1mo")
            row["crush"] = crush(prices, meal, oil)[-15:]
            require(row["crush"], "unmatched crush legs")
        result[key] = row
    require("soybeans" in result and len(result) >= 6, "too few quoted markets")
    return result


def securities(today, cache):
    result = {}
    for ticker in [
        *SYMBOLS,
        "SPY",
        "QQQ",
        "SOXX",
        "XLE",
        "DBA",
        "COPX",
        "SMH",
        "UUP",
        "GLD",
        "USO",
        "UNG",
    ]:
        try:
            series = quotes(ticker, "5y")
            require(len(series) >= 30, "short quote history")
            # Retain full daily history privately for filing windows, ship only recent closes.
            (cache / (ticker + ".json")).write_text(json.dumps(series))
            result[ticker] = series[-63:]
        except (
            requests.RequestException,
            ValueError,
            KeyError,
            IndexError,
            TypeError,
        ) as e:
            print(ticker, e, flush=True)
            if isinstance(e, requests.HTTPError) and e.response.status_code == 429:
                raise
        time.sleep(0.42)
    require(len(result) >= 22, "partial quote response")
    return result


def reaction(series, day):
    idx = next((i for i, p in enumerate(series) if p[0] >= day), len(series))
    if (
        not idx
        or idx >= len(series)
        or (date.fromisoformat(day) - date.fromisoformat(series[idx - 1][0])).days > 7
    ):
        return None
    return [
        series[idx - 1],
        series[idx],
        series[idx + 4] if idx + 4 < len(series) else None,
    ]


def filings(today, cache):
    result = {}
    for ticker, cik in SYMBOLS.items():
        time.sleep(0.28)
        response = requests.get(
            f"https://data.sec.gov/submissions/CIK{cik:010}.json",
            headers={"User-Agent": "NISAR market explorer (public market research)"},
            timeout=(7, 25),
        )
        response.raise_for_status()
        doc = response.json()
        require(
            ticker in doc["tickers"],
            f"issuer mismatch {ticker} {doc['name']} {doc['tickers']}",
        )
        recent = doc["filings"]["recent"]
        rows = []
        path = cache / (ticker + ".json")
        series = json.loads(path.read_bytes()) if path.is_file() else []
        for i, form in enumerate(recent["form"]):
            if form not in {"10-Q", "10-K", "8-K", "6-K", "20-F", "13F-HR", "13F-HR/A"}:
                continue
            day = recent["filingDate"][i]
            accession = recent["accessionNumber"][i]
            rows.append(
                {
                    "date": day,
                    "report": recent["reportDate"][i],
                    "accepted": recent["acceptanceDateTime"][i],
                    "form": form,
                    "accession": accession,
                    "file": recent["primaryDocument"][i],
                    "move": reaction(series, day),
                }
            )
            if len(rows) == 12:
                break
        require(rows, "no corporate reports")
        result[ticker] = {
            "cik": cik,
            "name": doc["name"],
            "reports": rows,
            "strike": reaction(series, "2024-08-16")
            if ticker in {"BHP", "RIO"}
            else None,
        }
    return result


def volatility(today, cache):
    result = {}
    for key in ["OVX", "GVZ", "VIX"]:
        rows = list(
            csv.reader(
                get(
                    f"https://cdn.cboe.com/api/global/us_indices/daily_prices/{key}_History.csv"
                ).text.splitlines()
            )
        )
        result[key] = [
            [
                datetime.strptime(r[0], "%m/%d/%Y").date().isoformat(),
                round(float(r[-1]), 3),
            ]
            for r in rows[-64:]
            if r and r[-1]
        ]
        require(len(result[key]) >= 50, "incomplete index")
    return result


def macro(today, cache):
    def fred(key):
        body = get(
            "https://fred.stlouisfed.org/graph/fredgraph.csv", {"id": key}, timeout=78
        ).text
        rows = [
            [r[0], float(r[1])]
            for r in csv.reader(body.splitlines())
            if len(r) == 2
            and re.fullmatch(r"\d{4}-\d\d-\d\d", r[0])
            and r[1] not in (".", "")
        ]
        require(len(rows) > 60, key)
        return key, rows[-63:]

    return dict(
        gather(
            ["CUSR0000SAF11", "CPIAUCSL", "DGS2", "DGS10", "DTWEXBGS", "DFF", "T10YIE"],
            fred,
        )
    )


def as_day(value):
    if isinstance(value, datetime):
        return value.date().isoformat()
    return datetime.strptime(value, "%m/%d/%Y").date().isoformat()


def gtr(table, sheet):
    from openpyxl import load_workbook

    url = f"https://www.ams.usda.gov/sites/default/files/media/GTR{table}.xlsx"
    book = load_workbook(
        io.BytesIO(get(url, timeout=65).content), read_only=True, data_only=True
    )
    try:
        yield from book[sheet].values
    finally:
        book.close()


def sales(today, cache):
    result = defaultdict(list)
    grains = {
        107: "wheat",
        801: "soybeans",
        901: "meal",
        902: "soyOil",
        1505: "rice",
        401: "corn",
    }
    for table in (14, 16, 17):
        rows = gtr(f"Table{table}", "Weekly Data")
        next(rows)
        header = next(rows)
        indices = (
            (6, 9, 11, 12, 10, 13, 14) if table == 14 else (7, 10, 12, 13, 14, 16, 17)
        )
        require(
            str(header[indices[2]]).strip() == "Net Sales"
            and str(header[indices[-1]]).strip() == "Total Commitment",
            "GTR headers changed",
        )
        for row in rows:
            if not str(row[0]).strip().isdigit():
                continue
            code = int(row[0])
            key = (
                grains.get(code)
                if table == 14
                else ("soybeansChina" if table == 16 else "wheatChina")
                if code == 5700
                else None
            )
            if not key or not row[2]:
                continue
            counts = [round(float(row[i]) * 1000) for i in indices]
            if abs(counts[3] + counts[5] - counts[6]) > 2:
                raise ValueError("Commitments fail reconciliation")
            result[key].append(
                dict(
                    day=as_day(row[2]),
                    season=row[5],
                    **dict(
                        zip(
                            [
                                "new",
                                "cancel",
                                "net",
                                "open",
                                "shipped",
                                "cumulative",
                                "total",
                            ],
                            counts,
                        )
                    ),
                )
            )
    require(
        all(result[k] for k in ("soybeans", "wheat", "soybeansChina")),
        "missing export reports",
    )
    return {k: sorted(rows, key=lambda x: x["day"]) for k, rows in result.items()}


def weekly(rows, today):
    values = {
        d: round(float(v), 4)
        for d, v in rows
        if isinstance(v, (float, int)) and math.isfinite(v) and d <= today.isoformat()
    }
    require(len(values) > 250, "insufficient weekly history")
    return [list(pair) for pair in sorted(values.items())[-585:]]


def freight(today, cache):
    def read(table, sheet, cols):
        series = defaultdict(list)
        for r in gtr(table, sheet):
            if isinstance(r[0], datetime):
                for k, idx in cols.items():
                    series[k].append((as_day(r[0]), r[idx]))
        return {k: weekly(series[k], today) for k in cols}

    return {
        **read("Table1", "Data", {"truck": 8, "rail": 9, "ocean": 11, "pacific": 12}),
        **read("Figure10Table9", "Per Ton Rates", {"barge": 13}),
        **read(
            "Table10", "Socrata_Data", {"lock": 19, "riverSoy": 22, "riverWheat": 13}
        ),
    }


def ams(code, **params):
    rows = get(
        f"https://agtransport.usda.gov/resource/{code}.json",
        {"$" + k: v for k, v in params.items()},
        timeout=65,
    ).json()
    require(0 < len(rows) < params["limit"], "truncated USDA response")
    return rows


def corridor(today, cache):
    rows = ams(
        "an4w-mnp7",
        where=f"commodity='Soybeans' AND destination='Gulf - Louisiana' AND date > '{today.year - 11}-01-01'",
        select="date,origin,origin_bid,destination_bid,price_spread",
        order="date",
        limit=9000,
    )
    results = defaultdict(list)
    for r in rows:
        if not all(k in r for k in ("origin_bid", "destination_bid", "price_spread")):
            continue
        a, b, gap = map(
            float, (r["origin_bid"], r["destination_bid"], r["price_spread"])
        )
        if a <= 0 or b <= 0 or abs((b - a) - gap) > 0.011:
            continue
        results[r["origin"]].append([r["date"][:10], round(b - a, 4), a, b])
    require(len(results["Iowa"]) > 260, "incomplete bids")
    return {
        k: (v if k in ("Iowa", "Illinois") else v[-56:])
        for k, v in results.items()
        if len(v) > 250
    }


def inspections(today, cache):
    # FGIS reports by destination, not the location of the buyer or proof of arrival.
    result = {}
    for grain in ("SOYBEANS", "WHEAT"):
        base = f"grain='{grain}' AND date > '{today.year - 11}-01-01' AND ams_reg in ('PACIFIC','GULF','LAKES','ATLANTIC','INTERIOR')"

        def fetch(where):
            rows = ams(
                "sruw-w49i",
                where=where,
                select="date,sum(mt) as tons",
                group="date",
                order="date",
                limit=950,
            )
            return {r["date"][:10]: int(r["tons"]) for r in rows}

        totals = fetch(base)
        china = fetch(base + " AND destination='CHINA'")
        require(
            len(totals) > 505 and china and set(china) <= set(totals), "incomplete FGIS"
        )
        result[grain.lower()] = [[d, n, china.get(d, 0)] for d, n in totals.items()]
    return result


def brazil(today, cache):
    month = today.replace(day=1) - timedelta(days=1)
    body = {
        "flow": "export",
        "monthDetail": True,
        "period": {"from": f"{month.year - 10}-01", "to": month.strftime("%Y-%m")},
        "filters": [
            {"filter": "heading", "values": ["1201"]},
            {"filter": "country", "values": [160]},
        ],
        "details": ["country"],
        "metrics": ["metricKG", "metricFOB"],
    }
    response = requests.post(
        "https://api-comexstat.mdic.gov.br/general?language=en",
        json=body,
        timeout=(10, 75),
    )
    response.raise_for_status()
    rows = response.json()["data"]["list"]
    series = sorted(
        [
            [
                r["year"] + "-" + str(r["monthNumber"]).zfill(2),
                round(int(r["metricKG"]) / 1000, 3),
                int(r["metricFOB"]),
            ]
            for r in rows
            if r["country"] == "China"
        ]
    )
    require(len(series) >= 60, "incomplete HS 1201 trade")
    return series


def river(today, cache):
    site = (
        "https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items"
    )
    rows = get(
        site,
        {
            "monitoring_location_id": "USGS-07010000",
            "parameter_code": "00065",
            "f": "json",
        },
    ).json()["features"]
    latest = max(
        (r["properties"] for r in rows if r["properties"]["unit_of_measure"] == "ft"),
        key=lambda x: x["time"],
    )
    mem = get("https://api.water.noaa.gov/nwps/v1/gauges/memt1/stageflow").json()

    def series(key):
        require(mem[key]["primaryUnits"] == "ft", "invalid river units")
        return sorted(
            [
                [r["validTime"], r["primary"]]
                for r in mem[key]["data"]
                if isinstance(r["primary"], (int, float)) and -100 < r["primary"] < 150
            ]
        )

    observed = series("observed")
    forecast = [r for r in series("forecast") if r[0] > observed[-1][0]]
    return {
        "stl": [latest["time"], float(latest["value"])],
        "approval": latest["approval_status"],
        "issued": mem["forecast"]["issuedTime"],
        "memphis": observed[::-6][:29][::-1],
        "forecast": forecast[:20],
    }


def refining(today, cache):
    import xlrd

    result = {}
    for area in [1, 2, 3, 4, 5]:
        url = f"https://www.eia.gov/dnav/pet/xls/PET_PNP_WIUP_DCU_R{area}0_W.xls"
        book = xlrd.open_workbook(file_contents=get(url).content)
        sheet = book.sheet_by_index(1)
        require(
            "Percent Utilization" in sheet.cell_value(2, 4), "missing PADD utilization"
        )
        rows = []
        for i in range(sheet.nrows - 584, sheet.nrows):
            r = sheet.row_values(i)
            if isinstance(r[4], (float, int)):
                rows.append(
                    [
                        xlrd.xldate_as_datetime(r[0], book.datemode).date().isoformat(),
                        r[4],
                        r[1],
                    ]
                )
        require(len(rows) >= 500, "partial EIA district")
        result[str(area)] = rows
    return result


def grid(today, cache):
    # Local data date and hour convention, skip the partial last day and DST days.
    series = defaultdict(lambda: defaultdict(list))
    month = today.month
    dates = [today]
    if month in (1, 7) or today.day < 15 and month in (2, 8):
        dates.append(today - timedelta(days=60))
    for day in dates:
        period = "Jan_Jun" if day.month <= 6 else "Jul_Dec"
        url = f"https://www.eia.gov/electricity/gridmonitor/sixMonthFiles/EIA930_BALANCE_{day.year}_{period}.csv"
        response = get(url, timeout=85)
        rows = csv.DictReader(io.StringIO(response.content.decode("utf-8-sig")))
        for r in rows:
            area = r["Balancing Authority"]
            if area not in (
                "PJM",
                "MISO",
                "ERCO",
                "CISO",
                "NYIS",
                "ISNE",
                "SWPP",
                "TVA",
                "AZPS",
                "FPL",
            ):
                continue
            value = r["Demand (MW)"]
            if value and float(value) > 0:
                series[area][r["Data Date"]].append(float(value))
    result = {
        a: sorted(
            [
                [as_day(d), round(sum(v) / 24), round(max(v))]
                for d, v in days.items()
                if len(v) == 24 and as_day(d) < today.isoformat()
            ]
        )[-45:]
        for a, days in series.items()
    }
    require(
        len(result) == 10 and all(len(v) >= 20 for v in result.values()),
        "incomplete daily demand",
    )
    return result


def generation(today, cache):
    from lxml import html
    from openpyxl import load_workbook

    base = "https://www.eia.gov/electricity/data/eia860m/"

    links = html.fromstring(get(base).content).xpath("//a/@href")
    for url in links:
        link = re.fullmatch(
            r"/electricity/data/eia860m/(?:archive/)?xls/([a-z]+)_generator(\d{4})\.xlsx",
            url,
            re.IGNORECASE,
        )
        if not link:
            continue
        month = datetime.strptime(link[1] + link[2], "%B%Y").strftime("%Y-%m")
        if month >= today.strftime("%Y-%m"):
            continue
        response = get("https://www.eia.gov" + url, timeout=90)
        if response.content[:2] == b"PK":
            break
    else:
        raise ValueError("No published inventory")
    book = load_workbook(io.BytesIO(response.content), read_only=True, data_only=True)
    plants = {}
    try:
        rows = book["Operating"].values
        next(rows)
        next(rows)
        header = [str(k).replace("\n", " ").strip() for k in next(rows)]
        require(
            header[12].startswith("Nameplate Capacity")
            and header[35:37] == ["Latitude", "Longitude"],
            "unexpected EIA-860M sheet",
        )
        for row in rows:
            if (
                len(row) < 37
                or row[35] is None
                or row[36] is None
                or not isinstance(row[12], (int, float))
            ):
                continue
            if not isinstance(row[35], (int, float)) or not isinstance(
                row[36], (int, float)
            ):
                continue
            if not (18 < row[35] < 73 and -180 < row[36] < -60):
                continue
            key = str(row[2])
            item = plants.setdefault(
                key,
                {
                    "id": key,
                    "operator": row[1],
                    "name": row[3],
                    "state": row[6],
                    "area": row[8],
                    "lat": round(row[35], 4),
                    "lon": round(row[36], 4),
                    "mw": 0,
                    "fuels": defaultdict(float),
                },
            )
            item["mw"] = round(item["mw"] + row[12], 2)
            item["fuels"][row[16]] += row[12]
    finally:
        book.close()
    # A balanced map sample. Select up to five largest plants by nameplate per grid.
    sample = []
    for area in (
        "PJM",
        "MISO",
        "ERCO",
        "CISO",
        "NYIS",
        "ISNE",
        "SWPP",
        "TVA",
        "AZPS",
        "FPL",
    ):
        top = sorted(
            (p for p in plants.values() if p["area"] == area), key=lambda x: -x["mw"]
        )[:5]
        for p in top:
            fuel = p.pop("fuels")
            sample.append({**p, "primary": max(fuel, key=fuel.get)})
    require(len(sample) >= 40, "incomplete generator inventory")
    return {"month": month, "url": "https://www.eia.gov" + link[0], "plants": sample}


def holdings(today, cache):
    # Validate the actual filing dates and accessions with EDGAR. Use the public
    # consolidated table mirror for a manager whose 13Fs split holdings into lots.
    filing = get("https://data.sec.gov/submissions/CIK0001067983.json").json()[
        "filings"
    ]["recent"]
    result = []
    for i, f in enumerate(filing["form"]):
        if f not in ("13F-HR", "13F-HR/A"):
            continue
        day = filing["reportDate"][i]
        if any(r["day"] == day for r in result):
            continue
        accession = filing["accessionNumber"][i]
        if f.endswith("/A"):
            # An amendment may only report additions, never assume it replaces a full filing.
            continue
        url = "https://13f.info/data/13f/" + accession.replace("-", "")
        previous = cache / f"holdings-{accession}.json"
        if previous.is_file():
            rows = json.loads(previous.read_bytes())
        else:
            rows = get(url).json()["data"]
            require(len(rows) > 10, "incomplete table")
            previous.write_text(json.dumps(rows))
            time.sleep(0.7)
        counts = defaultdict(int)
        for r in rows:
            if r[0] in SYMBOLS and not r[7] and not r[8] and isinstance(r[6], int):
                counts[r[0]] += r[6]
        require(counts, "no matched common stock")
        result.append(
            {
                "day": day,
                "filed": filing["filingDate"][i],
                "accession": accession,
                "shares": dict(counts),
            }
        )
        if len(result) >= 6:
            break
    return sorted(result, key=lambda r: r["day"])


def policy(today, cache):
    from lxml import html

    result = {}
    for page in range(1, 7):
        doc = html.fromstring(get("https://qr.wto.org/en/qrs", {"page": page}).content)
        for row in doc.xpath("//tr[td]"):
            cols = [" ".join(c.text_content().split()) for c in row.xpath("./td")]
            if len(cols) < 5 or not re.match(r"#\d+", cols[0]) or not cols[3]:
                continue
            if re.search(
                "swabs|balloon|wax|pesticide|paint|reactors|lubricant",
                cols[2],
                re.IGNORECASE,
            ):
                continue
            tags = [
                key
                for key, pattern in TOPICS.items()
                if re.search(pattern, cols[2], re.IGNORECASE)
            ]
            if not tags:
                continue
            number = cols[0].split()[0][1:]

            def stamp(v):
                return (
                    datetime.strptime(v, "%d/%m/%Y").date().isoformat() if v else None
                )

            result[number] = {
                "id": number,
                "country": cols[1],
                "description": cols[2],
                "start": stamp(cols[3]),
                "end": stamp(cols[4]),
                "tags": tags,
            }
        time.sleep(0.3)
    require(result, "no relevant WTO records")
    return list(result.values())[:32]


TOPICS = {
    "soybeans": r"\bsoy(?:a|beans?|meal)?\b",
    "wheat": r"\bwheat\b",
    "rice": r"\brice\b",
    "sugar": r"\bsugar\b",
    "coffee": r"\bcoffee\b",
    "cocoa": r"\bcocoa\b",
    "cotton": r"\bcotton\b",
    "palm": r"\bpalm oil\b",
    "oil": r"\b(?:opec\+?|oil|petroleum|crude|refiner(?:y|ies)|jet fuel)\b",
    "gas": r"\b(?:natural gas|LNG|henry hub|oil and gas)\b",
    "copper": r"\b(?:copper|escondida)\b",
    "lithium": r"\b(?:lithium|critical minerals)\b",
    "chips": r"\b(?:TSMC|semiconductors?|Nvidia)\b",
    "power": r"\b(?:electricity|power grid|data cent(?:er|re)s?)\b",
    "shipping": r"\b(?:Panama Canal|Suez|Red Sea|Strait of Hormuz|freight rates|container shipping|shipping routes?)\b",
    "food": r"\b(?:food prices?|food inflation|grocery prices?)\b",
}
SEARCHES = [
    "(soybeans OR wheat OR rice) (exports OR harvest OR USDA)",
    '(cocoa OR coffee OR cotton OR sugar OR "palm oil") (exports OR prices OR supply)',
    '(copper OR lithium OR "critical minerals") (mine OR prices OR production)',
    '("natural gas" OR LNG OR "crude oil") (storage OR prices OR exports)',
    '("data centers" OR TSMC OR semiconductors) (power OR factory OR capacity)',
    '("Panama Canal" OR "Suez Canal" OR "freight rates" OR "Strait of Hormuz") shipping',
    '("food inflation" OR "grocery prices") (US OR CPI)',
    '("USDA" "sale" soybeans OR wheat) ("private exporters" OR "flash sale" OR "daily export")',
]


def cover_url(value):
    # Only use image metadata supplied by the feed. Never crawl article URLs.
    if not value or len(value) > 2048 or re.search(r"[\s\\]", value):
        return None
    try:
        parts = urlsplit(value)
        if (
            parts.scheme == "https"
            and parts.port in (None, 443)
            and parts.username is None
            and re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", parts.hostname or "")
        ):
            return value
    except ValueError:
        return None


def news_entry(title, publisher, link, stamp, source, image=None):
    parts = urlsplit(link)
    if (
        parts.scheme != "https"
        or not parts.hostname
        or parts.username
        or len(link) > 1800
        or len(title) > 220
    ):
        return None
    tags = [
        key
        for key, pattern in TOPICS.items()
        if re.search(pattern, title, re.IGNORECASE)
    ]
    if not tags or not publisher or len(title) < 18:
        return None
    if re.search(
        r"\b(?:recipe|picks|buy now|stock to buy|coupon|calories|betting|horoscope|football|footballer|odds|heart health|beauty|skincare|Olive oil)\b",
        title,
        re.IGNORECASE,
    ):
        return None
    cover = cover_url(image)
    return {
        **({"image": cover} if cover else {}),
        "title": title,
        "publisher": publisher,
        "url": link,
        "at": stamp,
        "via": source,
        "tags": tags,
    }


def gdelt(today, cache):
    # GDELT can advertise a quarter-hour before that archive is available.
    # Exclude future buckets, and walk back only through the preceding hour.
    base = "https://data.gdeltproject.org/gdeltv2/"
    index = get(base + "lastupdate.txt").text
    newest = re.search(r"/(\d{14})\.gkg\.csv\.zip", index)[1]
    stamp = datetime.strptime(newest, "%Y%m%d%H%M%S").replace(tzinfo=UTC)
    now = datetime.now(UTC)
    for minutes in range(0, 61, 15):
        candidate = stamp - timedelta(minutes=minutes)
        if candidate > now:
            continue
        try:
            data = get(base + candidate.strftime("%Y%m%d%H%M%S.gkg.csv.zip")).content
        except requests.HTTPError as e:
            if e.response.status_code == 404:
                continue
            raise
        rows = gdelt_titles(data)
        if rows:
            return rows
    raise ValueError("No relevant completed GKG edition in the last hour")


def gdelt_titles(data):
    import html
    import zipfile

    rows = []
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        info = archive.infolist()[0]
        require(info.file_size < 120_000_000, "oversized GKG sample")
        for b in archive.open(info):
            fields = b.decode("utf8", "ignore").strip().split("\t")
            if len(fields) < 26:
                continue
            title = re.search("<PAGE_TITLE>(.*?)</PAGE_TITLE>", fields[-1])
            if not title:
                continue
            label = html.unescape(title[1])
            if not re.search(
                r"\b(?:trade|prices?|supply|exports?|demand|production|power|energy|imports?|mining|market|crop|growth|futures|shipping|refinery|port|plant|drought|facility|chips)\b",
                label,
                re.IGNORECASE,
            ):
                continue
            stamp = (
                datetime.strptime(fields[1], "%Y%m%d%H%M%S")
                .replace(tzinfo=UTC)
                .isoformat()
            )
            # GKG 2.1 column 19 is the publisher's social sharing image.
            item = news_entry(
                label, fields[3], fields[4], stamp, "GDELT", html.unescape(fields[18])
            )
            if item:
                rows.append(item)
    return rows[:12]


def rss_cover(item):
    media = "{http://search.yahoo.com/mrss/}"
    for node in item:
        if node.tag == media + "thumbnail" or (
            node.tag in ("enclosure", media + "content")
            and (node.get("medium") == "image" or node.get("type", "").startswith("image/"))
        ):
            return node.get("url")


def headlines(today, cache):
    from lxml import etree

    def read(query):
        data = get(
            "https://news.google.com/rss/search",
            {"q": query + " when:7d", "hl": "en-US", "gl": "US", "ceid": "US:en"},
        ).content
        doc = etree.fromstring(
            data, parser=etree.XMLParser(resolve_entities=False, no_network=True)
        )
        items = []
        for item in doc.findall("./channel/item"):
            publisher = item.findtext("source") or ""
            title = (item.findtext("title") or "").removesuffix(" - " + publisher)
            stamp = parsedate_to_datetime(item.findtext("pubDate")).astimezone(UTC)
            if (
                stamp > datetime.now(UTC) + timedelta(minutes=5)
                or (today - stamp.date()).days > 7
            ):
                continue
            row = news_entry(
                title,
                publisher,
                item.findtext("link") or "",
                stamp.isoformat(),
                "Google News",
                rss_cover(item),
            )
            if row:
                items.append(row)
        return sorted(items, key=lambda r: r["at"], reverse=True)[:9]

    # Space out the RSS requests. Stop the batch on a rate limit rather than
    # continuing queued searches and replacing a complete edition with a subset.
    out = {}
    for index, query in enumerate(SEARCHES):
        if index:
            time.sleep(2)
        for row in read(query):
            out[row["url"]] = row
    require(len(out) >= 12, "incomplete headlines")
    return sorted(out.values(), key=lambda r: r["at"], reverse=True)


def harvest(today, cache, crop="Soybeans"):
    import zipfile

    from lxml import html

    base = "https://esmis.nal.usda.gov"
    urls = html.fromstring(get(base + "/publication/crop-progress").content).xpath(
        '//a[contains(@href,"/prog") and contains(@href,".zip")]/@href'
    )
    rows = {}
    for link in dict.fromkeys(urls):
        require(
            re.fullmatch(r"/sites/default/release-files/\d+/prog\d+.zip", link),
            "unexpected release path",
        )
        path = cache / ("nass-" + link.rsplit("/", 1)[-1])
        content = path.read_bytes() if path.exists() else get(base + link).content
        with zipfile.ZipFile(io.BytesIO(content)) as z:
            raw = z.read("prog_all_tables.csv").decode("cp1252")
        if not path.exists():
            path.write_bytes(content)
        key = None
        for row in csv.reader(io.StringIO(raw)):
            if len(row) < 3:
                continue
            if row[1] == "t" and row[2].startswith(crop + " Harvested"):
                key = row[0]
                week = stamp = None
            if row[0] != key or len(row) != 7:
                continue
            if row[1] == "h" and row[2] == "State":
                week = row[5].rstrip(",").strip()
            elif row[1] == "h" and week and re.fullmatch(r"20\d\d", row[5]):
                stamp = (
                    datetime.strptime(week + " " + row[5], "%B %d %Y")
                    .date()
                    .isoformat()
                )
                week = None
            elif (
                row[1] == "d"
                and stamp
                and re.match(r"\d+ States", row[2])
                and row[5].isdigit()
                and row[6].isdigit()
            ):
                rows[stamp] = [stamp, int(row[5]), int(row[6]), row[2], base + link]
    return [rows[k] for k in sorted(rows)]


def observations(key, data):
    """Return comparable observation dates for every independent series."""
    if not data:
        return {}
    if key in {
        "securities",
        "volatility",
        "macro",
        "inspections",
        "corridor",
        "freight",
        "refining",
        "grid",
    }:
        return {k: v[-1][0] for k, v in data.items()}
    if key == "strips":
        return {k: v["day"] for k, v in data.items()}
    if key == "filings":
        return {k: v["reports"][0]["date"] for k, v in data.items()}
    if key == "sales":
        return {k: v[-1]["day"] for k, v in data.items()}
    if key in ("brazil", "harvest"):
        return {key: data[-1][0]}
    if key == "policy":
        return {key: max(v["start"] for v in data)}
    if key == "holdings":
        return {key: data[-1]["day"]}
    if key == "river":
        return {"stl": data["stl"][0], "memphis": data["memphis"][-1][0]}
    if key == "generation":
        return {key: data["month"]}
    if key in ("gdelt", "headlines"):
        return {key: max(r["at"] for r in data)}
    raise ValueError("Unknown series: " + key)


def validate(key, new, old):
    before, after = observations(key, old), observations(key, new)
    # Some state bid series or export destinations can stop reporting.
    if any(
        after.get(k, "") < day
        for k, day in before.items()
        if k in after or key not in ("sales", "corridor")
    ):
        raise ValueError("missing or older series in " + key)
    require(after and all(after.values()), "missing observation")
    return max(after.values())
