"""Public observations for the Markets map. No account keys or user queries."""

import csv
import io
import json
import re
import statistics
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urljoin

import market_context as ctx
import requests


def get(url, params=None, timeout=35):
    response = requests.get(
        url,
        params=params,
        timeout=(8, timeout),
        headers={"User-Agent": "NISAR-Markets/1.0 (public data research)"},
    )
    response.raise_for_status()
    return response


def require(test, message):
    if not test:
        raise ValueError(message)


def gather(items, fn, workers=3):
    """Bound remote concurrency and keep a failed batch out of the published data."""
    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(fn, items))


def ndvi_samples(doc):
    bands = defaultdict(dict)
    for row in doc["subset"]:
        bands[row["calendar_date"]][row["band"].split("days_")[-1]] = row["data"]
    result = {}
    for day, rasters in bands.items():
        # NASA MOD13Q1.006/061 pixel reliability 0 = good. Exclude fill, snow,
        # clouds and marginal pixels. No interpolation when a scene is too sparse.
        values = [
            v / 10000
            for v, flag in zip(
                rasters["NDVI"], rasters["pixel_reliability"], strict=True
            )
            if flag == 0 and -2000 <= v <= 10000
        ]
        if len(values) >= len(rasters["NDVI"]) * 0.25:
            result[day] = [round(statistics.median(values), 4), len(values)]
    return result


def greenness(today, cache):
    # Request the same MODIS composite numbers in each year, including across Jan 1.
    # Cache closed historical windows. ORNL accepts at most 10 composites per call.
    url = "https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset"
    end = today - timedelta(days=15)

    def cycle(d):
        return d.year * 23 + (d.timetuple().tm_yday - 1) // 16

    def tag(i):
        return f"A{i // 23}{1 + (i % 23) * 16:03d}"

    def sample(item):
        index, (name, _, lat, lon, _) = item
        years = []
        for prior in range(4):
            last = cycle(end) - prior * 23
            first = last - 7
            file = cache / f"ndvi-{lat}-{lon}-{tag(last)}.json"
            if prior and file.exists():
                rows = json.loads(file.read_bytes())
            else:
                r = get(
                    url,
                    {
                        "latitude": lat,
                        "longitude": lon,
                        "startDate": tag(first),
                        "endDate": tag(last),
                        "kmAboveBelow": 2,
                        "kmLeftRight": 2,
                    },
                    60,
                )
                rows = ndvi_samples(r.json())
                if prior and rows:
                    file.write_text(json.dumps(rows))
                time.sleep(0.35)
            years.append(
                {cycle(date.fromisoformat(k)): [k, *v] for k, v in rows.items()}
            )
        series = []
        for i, (day, value, pixels) in sorted(years[0].items()):
            past = [
                year[i - j * 23][1]
                for j, year in enumerate(years[1:], 1)
                if i - j * 23 in year
            ]
            if len(past) >= 2:
                series.append(
                    [day, value, round(statistics.mean(past), 4), pixels, len(past)]
                )
        print("MODIS", name, len(series), flush=True)
        return f"site{index}", series

    result = {k: v for k, v in gather(enumerate(ctx.SITES), sample, 2) if v}
    require(result, "no valid composites")
    return result


def shipments(today, cache):
    url = "https://agtransport.usda.gov/resource/sruw-w49i.json"
    start = today - timedelta(days=102)
    data = get(
        url,
        {
            "$select": "date,grain,ams_reg,destination,sum(mt) as tons",
            "$group": "date,grain,ams_reg,destination",
            "$where": f"date > '{start}' AND grain in ('WHEAT','SOYBEANS')",
            "$limit": 20000,
        },
    ).json()
    require(0 < len(data) < 20000, "incomplete inspection result")
    days = sorted({r["date"][:10] for r in data})[-12:]
    require(
        len(days) == 12
        and (date.fromisoformat(days[-1]) - date.fromisoformat(days[0])).days == 77,
        "incomplete weeks",
    )
    result = []
    for grain in ("WHEAT", "SOYBEANS"):
        for area in ("PACIFIC", "GULF", "LAKES", "ATLANTIC", "INTERIOR"):
            dest = defaultdict(lambda: [0] * len(days))
            for row in data:
                if (
                    row["date"][:10] in days
                    and row["grain"] == grain
                    and row["ams_reg"] == area
                ):
                    dest[row["destination"].title()][days.index(row["date"][:10])] += (
                        int(row["tons"])
                    )
            if dest:
                result.append(
                    {
                        "id": grain.lower(),
                        "region": area.title(),
                        "days": days,
                        "dest": dest,
                    }
                )
    require(len(result) >= 4, "not enough regions")
    return result


def cash(today, cache):
    import pymupdf

    url = "https://www.ams.usda.gov/mnreports/ams_3192.pdf"
    with pymupdf.open(stream=get(url).content, filetype="pdf") as pdf:
        body = "\n".join(p.get_text() for p in pdf)
    stamp = re.search(r"as of (\d+/\d+/\d+)", body)
    day = datetime.strptime(stamp[1], "%m/%d/%Y").date()
    rows = []
    for grain, kind in (("Soybeans", "soybeans"), ("Wheat", "wheat")):
        # Match the delivery code printed beside each bid to that exact CBOT month.
        strip = re.search(
            r"CBOT\s+" + grain + r"\s+((?:[\d.]+ \(\w+ \d+\)\s*)+)", body
        )[1]
        futures = {
            month: (float(price), label)
            for price, label in reversed(re.findall(r"([\d.]+) \((\w+ \d+)\)", strip))
            for month in ["FGHJKMNQUVXZ"[datetime.strptime(label, "%b %y").month - 1]]
        }
        block = re.split(
            r"US #1\s+(?:Soft Red Winter )?" + grain + r"\s+\(Bulk\)", body, 1
        )[1].split("US #1")[0]
        for chunk in block.split("Region/Location")[1:]:
            for m in re.finditer(
                r"\n([^\n]+)\nBid\n(?:Ordinary\n)?([^\n]+)\n[^\n]+\n[\d.\-]+\n[^\n]+\n([\d.]+)\n(?:[\d.]+\n)?DLVD-T\nCurrent",
                chunk,
            ):
                place, basis, avg = m.groups()
                codes = set(re.findall(r"\d([A-Z])", basis))
                if len(codes) != 1 or not codes.issubset(futures):
                    continue
                settle, label = futures[codes.pop()]
                value = round(100 * float(avg), 3)
                diff = round(value - settle, 3)
                spread = [float(x) for x in re.findall(r"(-?[\d.]+)[A-Z]", basis)]
                if not spread or not min(spread) - 0.05 <= diff <= max(spread) + 0.05:
                    continue
                rows.append(
                    {
                        "id": kind,
                        "day": str(day),
                        "place": place,
                        "price": value,
                        "contract": label,
                        "settle": settle,
                        "basis": diff,
                        "reported": basis,
                    }
                )
    require(
        {x["id"] for x in rows} == {"soybeans", "wheat"}, "unexpected grain bids format"
    )
    return rows


def storage(today, cache):
    import xlrd

    data = {}
    for key, path, check in [
        ("oil", "pet/hist_xls/WCESTUS1w", "excluding SPR"),
        ("gas", "ng/hist_xls/NW2_EPG0_SWO_R48_BCFw", "Lower 48 States"),
    ]:
        url = "https://www.eia.gov/dnav/" + path + ".xls"
        book = xlrd.open_workbook(file_contents=get(url).content)
        tab = book.sheet_by_name("Data 1")
        require(check in tab.cell_value(2, 1), "unexpected EIA series")
        series = [
            (xlrd.xldate_as_datetime(d, book.datemode).date(), v)
            for d, v in list(zip(tab.col_values(0), tab.col_values(1)))[-300:]
        ]
        d, _val = series[-1]
        prior = [
            v
            for day, v in series
            if any(abs((d - day).days - i * 365) <= 3 for i in range(1, 6))
        ]
        require(
            len(prior) == 5 and all(v > 0 for _, v in series[-13:]),
            "incomplete inventory series",
        )
        data[key] = {
            "url": url,
            "day": str(d),
            "series": [[str(day), v] for day, v in series[-13:]],
            "mean": round(statistics.mean(prior), 1),
            "low": min(prior),
            "high": max(prior),
        }
    return data


def pipes(today, cache):
    data = []
    for key, place, code, lat, lon in [
        ("IT-TSO-0001ITP-00040entry", "Tarvisio", "ITA", 46.51, 13.58),
        ("FR-TSO-0003ITP-00045entry", "Dunkerque", "FRA", 51.03, 2.37),
        ("BE-TSO-0001ITP-00106entry", "Zeebrugge ZPT", "BEL", 51.33, 3.21),
        ("DE-TSO-0005ITP-00188entry", "Dornum NETRA", "DEU", 53.65, 7.43),
        ("PL-TSO-0001ITP-00096entry", "Mallnow", "POL", 52.48, 14.49),
    ]:
        params = {
            "pointDirection": key,
            "from": str(today - timedelta(days=21)),
            "to": str(today - timedelta(days=1)),
            "indicator": "Physical Flow",
            "periodType": "day",
            "limit": -1,
        }
        raw = get("https://transparency.entsog.eu/api/v1/operationaldatas", params)
        series = {}
        for r in raw.json()["operationaldatas"]:
            if r["value"] is None:
                continue
            require(
                r["indicator"] == "Physical Flow"
                and r["unit"] == "kWh/d"
                and r["operatorKey"] + r["pointKey"] + r["directionKey"] == key,
                "wrong flow",
            )
            series[r["periodFrom"][:10]] = round(float(r["value"]) / 1e6, 2)
        if len(series) >= 7:
            data.append(
                {
                    "name": place,
                    "lat": lat,
                    "lon": lon,
                    "code": code,
                    "key": key,
                    "operator": key[:11],
                    "series": sorted(series.items())[-14:],
                    "url": raw.url,
                }
            )
    require(len(data) == 5, "incomplete gas flows")
    return data


PORTWATCH = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/"


def watch(service, where, fields="*"):
    rows = get(
        PORTWATCH + service + "/FeatureServer/0/query",
        {"where": where, "outFields": fields, "returnGeometry": "false", "f": "json"},
    ).json()
    require(not rows.get("exceededTransferLimit"), "truncated traffic")
    return [x["attributes"] for x in rows["features"]]


def maritime(today, cache):
    metadata = watch("PortWatch_chokepoints_database", "1=1")
    result = []
    for lo in range(0, len(metadata), 8):
        group = metadata[lo : lo + 8]
        ids = ",".join("'" + p["portid"] + "'" for p in group)
        records = watch(
            "Daily_Chokepoints_Data",
            f"portid IN ({ids}) AND date >= DATE '{today - timedelta(days=105)}'",
            "portid,date,n_total,n_dry_bulk,n_tanker",
        )
        for place in group:
            key = place["portid"]
            rows = sorted(
                (r for r in records if r["portid"] == key), key=lambda r: r["date"]
            )[-84:]
            require(
                len(rows) == 84
                and (
                    date.fromisoformat(rows[-1]["date"])
                    - date.fromisoformat(rows[0]["date"])
                ).days
                == 83,
                "missing transit days",
            )
            result.append(
                dict(
                    key=key,
                    name=place["portname"],
                    lat=round(place["lat"], 4),
                    lon=round(place["lon"], 4),
                    end=rows[-1]["date"],
                    **{
                        k: [
                            sum(r["n_" + k] for r in rows[i : i + 7])
                            for i in range(0, 84, 7)
                        ]
                        for k in ("total", "dry_bulk", "tanker")
                    },
                )
            )
    require(len(result) >= 20, "incomplete chokepoints")
    return result


def mining(today, cache):
    import lxml.html as lh

    for i in range(3):
        d = today - timedelta(days=i * 31)
        url = f"https://boletin.cochilco.cl/productos/boletin.asp?anio={d.year}&mes={d.month:02d}&tabla=tabla22"
        page = requests.get(url, timeout=25)
        if page.ok and "Escondida" in page.text and "Collahuasi" in page.text:
            break
    doc = lh.fromstring(page.content)
    table = [
        [c.text_content().strip() for c in row.xpath("td")] for row in doc.xpath("//tr")
    ]
    header = next(x for x in table if len(x) > 10 and "Escondida" in x[2])
    require("Collahuasi" in header[3], "unexpected COCHILCO table")
    result = []
    for name, i, lat, lon in [
        ("Escondida", 7, -24.27, -69.08),
        ("Collahuasi", 8, -20.98, -68.65),
        ("Los Pelambres", 9, -31.72, -70.49),
    ]:
        require(name.split()[-1] in header[i - 5], "unexpected mine header")
        series = []
        for r in table:
            if len(r) < 20 or not r[0].startswith("ENE/JAN"):
                continue
            year = re.search(r"20\d\d", r[0])[0]
            for m, v in enumerate(r[i].split(), 1):
                series.append(
                    [
                        year + f"-{m:02}",
                        round(float(v.replace(".", "").replace(",", ".")) * 1000),
                    ]
                )
        require(
            len(series) > 12 and all(len(x[0]) == 7 for x in series),
            "missing mine output",
        )
        result.append(
            {"name": name, "lat": lat, "lon": lon, "series": series, "url": url}
        )
    return result


def fields(today, cache):
    url = "https://factpages.sodir.no/public?/Factpages/external/tableview/field_production_monthly&rs:Command=Render&rc:Toolbar=false&rc:Parameters=f&IpAddress=not_used&CultureCode=en&rs:Format=CSV&Top100=false"
    sites = {
        "JOHAN SVERDRUP": (58.89, 2.54),
        "TROLL": (60.65, 3.72),
        "OSEBERG": (60.49, 2.83),
        "EKOFISK": (56.55, 3.21),
        "SNØHVIT": (71.6, 21.05),
        "ÅSGARD": (65.08, 6.83),
        "ORMEN LANGE": (63.5, 5.39),
    }
    series = defaultdict(list)
    for r in csv.DictReader(
        io.StringIO(get(url, timeout=90).content.decode("utf-8-sig"))
    ):
        key = r["prfInformationCarrier"]
        if key in sites and int(r["prfYear"]) >= today.year - 2:
            series[key].append(
                [
                    r["prfYear"] + "-" + r["prfMonth"].zfill(2),
                    float(r["prfPrdOilNetMillSm3"]),
                    float(r["prfPrdGasNetBillSm3"]),
                ]
            )
    require(len(series) >= 5, "no monthly field data")
    return [
        {
            "name": k.title(),
            "lat": sites[k][0],
            "lon": sites[k][1],
            "series": sorted(v)[-14:],
        }
        for k, v in series.items()
        if len(v) > 6
    ]


def crude(today, cache):
    lookup = {r["ISO3166-1-Alpha-2"]: k for k, r in ctx.countries().items()}
    records = defaultdict(list)
    for year in range(today.year - 1, today.year + 1):
        for prefix in (
            ["primaryyear", ""] if year == today.year else ["", "primaryyear"]
        ):
            url = f"https://www.jodidata.org/_resources/files/downloads/oil-data/annual-csv/primary/{prefix}{year}.csv"
            resp = requests.get(url, timeout=45)
            if resp.ok and b"REF_AREA" in resp.content[:100]:
                break
        if (
            not resp.ok
            and resp.status_code == 404
            and today.month <= 2
            and year == today.year
        ):
            continue
        resp.raise_for_status()
        for r in csv.DictReader(io.StringIO(resp.content.decode("utf-8-sig"))):
            key = lookup.get(r["REF_AREA"])
            if (
                key
                and r["UNIT_MEASURE"] == "KBD"
                and r["ENERGY_PRODUCT"] == "CRUDEOIL"
                and r["FLOW_BREAKDOWN"] == "TOTEXPSB"
                and r["OBS_VALUE"] not in ("-", "x", "")
            ):
                records[key].append([r["TIME_PERIOD"], round(float(r["OBS_VALUE"]), 1)])
    require(len(records) > 12, "no monthly exports")
    return {
        k: sorted(v)[-13:] for k, v in records.items() if len(v) > 1 and max(v)[1] > 0
    }


def mills_now(today, cache):
    import lxml.html as lh
    import xlrd

    base = "https://www.gov.br/agricultura/pt-br/assuntos/sustentabilidade/agroenergia/acompanhamento-da-producao-sucroalcooleira"
    y = today.year - (today.month < 4)
    page = lh.fromstring(get(f"{base}/{y}-{y + 1}").content)
    urls = [
        url
        for url in page.xpath("//a/@href")
        if url.startswith(base + "/") and url.lower().endswith(".xls")
    ]

    def read(url):
        sheet = xlrd.open_workbook(file_contents=get(url).content).sheet_by_index(0)
        day = datetime.strptime(
            re.search(
                r"final: *(\d+/\d+/\d+)", " ".join(map(str, sheet.row_values(0)))
            )[1],
            "%d/%m/%Y",
        ).date()
        values = {
            r[0]: [int(r[1]), int(r[2])]
            for r in (sheet.row_values(i) for i in range(sheet.nrows))
            if r[0] in ("SP", "MG", "GO", "PR", "MS", "MT", "AL", "PE")
        }
        require(len(values) >= 6, "missing mill data")
        return {"day": str(day), "url": url, "states": values}

    require(urls, "no mill reports")
    return sorted(gather(urls[-4:], read, 2), key=lambda r: r["day"])


def retail(today, cache):
    base = "https://data.humdata.org"
    countries = [
        "afghanistan",
        "pakistan",
        "egypt",
        "bangladesh",
        "indonesia",
        "philippines",
        "kenya",
        "nepal",
    ]

    def country(name):
        slug = "wfp-food-prices-for-" + name
        doc = get(base + "/api/3/action/package_show", {"id": slug}).json()["result"]
        item = next(
            v
            for v in doc["resources"]
            if "wfp_food_prices_" in v["url"] and v["url"].endswith(".csv")
        )
        require(item["url"].startswith(base + "/"), "unexpected WFP host")
        code = item["url"][-7:-4].upper()
        raw = get(item["url"], timeout=90)
        series = defaultdict(lambda: defaultdict(dict))
        for r in csv.DictReader(io.StringIO(raw.content.decode("utf-8-sig"))):
            if (
                r["date"] < str(today - timedelta(days=540))
                or r["pricetype"] != "Retail"
                or r["priceflag"] not in ("actual", "aggregate")
            ):
                continue
            product = r["commodity"]
            key = {
                "wheat": "wheat",
                "rice": "rice",
                "sugar": "sugar",
                "coffee": "coffee",
                "oil (palm)": "palm",
                "beans (soy)": "soybeans",
            }.get(
                product.lower().split(" (")[0]
                if not product.startswith(("Oil", "Beans"))
                else product.lower()
            )
            if product.startswith("Wheat flour"):
                key = "wheat"
            if not key or not r["price"] or float(r["price"]) <= 0:
                continue
            series[(key, product, r["unit"], r["currency"])][r["date"][:7]][
                r["market_id"]
            ] = float(r["price"])
        out = []
        for (key, product, unit, currency), data in series.items():
            months = sorted(data)
            if len(months) < 3:
                continue
            latest = months[-1]
            base_month = str(int(latest[:4]) - 1) + latest[4:]
            if base_month not in data:
                base_month = months[-2]
            # Compare only retail markets represented in BOTH months.
            ids = data[latest].keys() & data[base_month].keys()
            if not ids:
                continue
            values = [
                [m, round(statistics.median(data[m][k] for k in ids), 4)]
                for m in months
                if ids <= data[m].keys()
            ]
            out.append(
                {
                    "id": key,
                    "code": code,
                    "product": product,
                    "unit": unit,
                    "currency": currency,
                    "count": len(ids),
                    "start": base_month,
                    "series": values,
                    "url": base + "/dataset/" + slug,
                }
            )
        return out

    records = [r for group in gather(countries, country, 2) for r in group]
    require(len(records) >= 5, "too few retail series")
    return records


def releases(today, cache):
    import lxml.html as lh
    import xlrd

    base = "https://esmis.nal.usda.gov"
    doc = lh.fromstring(
        get(
            base + "/publication/world-agricultural-supply-and-demand-estimates"
        ).content
    )
    history = []
    links = {}
    for el in doc.xpath('//a[contains(@href,"/wasde") and contains(@href,".xls")]'):
        text = " ".join(el.text_content().split())
        if not re.match(r"^[A-Z][a-z]{2} [0-9]{1,2} 20[0-9]{2} - ", text):
            continue
        day = datetime.strptime(text.split(" - ")[0], "%b %d %Y").date()
        if day <= today:
            links[day] = urljoin(base, el.get("href"))
    for day, url in sorted(links.items(), reverse=True)[:9]:
        require(url.startswith(base + "/sites/"), "unknown release host")
        file = cache / ("wasde-" + str(day) + ".xls")
        if not file.exists() or day > today - timedelta(days=30):
            content = get(url).content
            book = xlrd.open_workbook(file_contents=content)
            file.write_bytes(content)
        else:
            book = xlrd.open_workbook(file)
        values = {}
        for page in book.sheets()[1:]:
            text = [
                " ".join(str(c).strip() for c in page.row_values(i) if c != "")
                for i in range(page.nrows)
            ]
            if page.name in ("Page 8", "Page 9"):
                for key, match in [
                    ("wheat", "Wheat "),
                    ("rice", "Rice, milled "),
                    ("cotton", "World "),
                ]:
                    if (page.name == "Page 8") == (key == "cotton"):
                        continue
                    start = next(
                        (
                            i
                            for i, t in enumerate(text)
                            if t.startswith(match) and re.search(r"20\d\d/", t)
                        ),
                        None,
                    )
                    if start is None:
                        continue
                    for i in range(start, min(start + 7, page.nrows)):
                        row = page.row_values(i)
                        if (
                            str(row[2]).strip() == day.strftime("%b")
                            and page.cell_value(i - 1, 1) == row[1]
                            and row[1]
                            and isinstance(page.cell_value(i - 1, 3), float)
                        ):
                            values[key] = [
                                str(row[1])[:7],
                                float(page.cell_value(i - 1, 3)),
                                float(row[3]),
                            ]
            if "soybeans" not in values and "World Soybean Supply" in " ".join(
                text[:10]
            ):
                for i in range(2, page.nrows):
                    if str(page.cell_value(i, 1)).strip() == day.strftime(
                        "%b"
                    ) and text[i - 1].startswith("World"):
                        season = next(
                            (
                                t[:7]
                                for t in reversed(text[:i])
                                if re.match(r"20\d\d/\d\d", t)
                            ),
                            None,
                        )
                        if (
                            "soybeans" not in values
                            and season
                            and isinstance(page.cell_value(i - 1, 3), float)
                        ):
                            values["soybeans"] = [
                                season,
                                float(page.cell_value(i - 1, 3)),
                                float(page.cell_value(i, 3)),
                            ]
        if values:
            history.append({"day": str(day), "url": url, "values": values})
    require(
        len(history) > 2 and len(history[0]["values"]) == 4, "missing world revisions"
    )
    return history


def progress(today, cache):
    import zipfile

    import lxml.html as lh

    base = "https://esmis.nal.usda.gov"
    doc = lh.fromstring(get(base + "/publication/crop-progress").content)
    series = defaultdict(list)
    for link in dict.fromkeys(
        doc.xpath('//a[contains(@href,"/prog") and contains(@href,".zip")]/@href')
    ):
        require(
            link.startswith("/sites/default/release-files/"), "unrecognized NASS link"
        )
        url = base + link
        file = cache / ("nass-" + Path(link).name)
        content = file.read_bytes() if file.exists() else get(url).content
        with zipfile.ZipFile(io.BytesIO(content)) as z:
            raw = z.read("prog_all_tables.csv").decode("cp1252")
        if not file.exists():
            file.write_bytes(content)
        headings = {}
        for row in csv.reader(io.StringIO(raw)):
            if len(row) < 3:
                continue
            if row[1] == "t" and "Condition" in row[2] and "Week Ending " in row[2]:
                crop = row[2].split(" Condition")[0]
                if crop in (
                    "Winter Wheat",
                    "Spring Wheat",
                    "Soybean",
                    "Rice",
                    "Cotton",
                ):
                    headings[row[0]] = (
                        crop,
                        datetime.strptime(
                            row[2].split("Week Ending ")[1], "%B %d, %Y"
                        ).date(),
                    )
            if row[1] == "d" and row[0] in headings and re.match(r"\d+ States", row[2]):
                crop, day = headings[row[0]]
                if (
                    len(row) != 8
                    or sum(int(v.replace("-", "0")) for v in row[3:]) != 100
                ):
                    continue
                series[crop].append(
                    [str(day), sum(int(v.replace("-", "0")) for v in row[-2:]), url]
                )
    require(series, "no crop ratings")
    return {key: sorted(v) for key, v in series.items()}


def forecast(today, cache):
    rows = get(
        "https://api.open-meteo.com/v1/forecast",
        {
            "latitude": ",".join(str(p[2]) for p in ctx.SITES),
            "longitude": ",".join(str(p[3]) for p in ctx.SITES),
            "daily": "precipitation_sum,temperature_2m_max",
            "forecast_days": 7,
        },
    ).json()
    result = {}
    for i, (row, site) in enumerate(zip(rows, ctx.SITES, strict=True)):
        require(
            abs(row["latitude"] - site[2]) < 1 and abs(row["longitude"] - site[3]) < 1,
            "wrong forecast grid",
        )
        data = row["daily"]
        require(
            len(data["time"]) == 7
            and all(
                isinstance(v, (float, int))
                for k in ("temperature_2m_max", "precipitation_sum")
                for v in data[k]
            ),
            "incomplete forecast",
        )
        result["site" + str(i)] = data
    return result


def hazard_cells(shapes, grids):
    """Count intersecting crop/field map pixels. Use the same five arc-minute raster as the map, excluding holes."""
    import numpy as np
    from PIL import Image, ImageDraw

    mask = Image.new("1", (4320, 2160))
    draw = ImageDraw.Draw(mask)
    for shape in shapes:
        for j, ring in enumerate(shape):
            if max(x for x, y in ring) - min(x for x, y in ring) > 180:
                continue
            draw.polygon(
                [((x + 180) * 12, (90 - y) * 12) for x, y in ring], fill=int(j == 0)
            )
    if not mask.getbbox():
        return {}
    x, y, u, v = mask.getbbox()
    hit = np.asarray(mask.crop((x, y, u, v)))
    return {
        k: count
        for k, image in grids.items()
        if (
            count := int(
                np.count_nonzero(hit & (np.asarray(image.crop((x, y, u, v))) > 0))
            )
        )
    }


def hazards(today, cache):
    from PIL import Image

    grids = {
        file.name.split("-")[1]: Image.open(file).copy()
        for file in Path("frontend/public/markets").glob("land-*-3d.png")
    }
    require(
        len(grids) == 9 and all(g.size == (4320, 2160) for g in grids.values()),
        "missing reference maps",
    )
    base = "https://www.gdacs.org/gdacsapi/api/"
    result = []
    for kind in ("FL", "WF", "TC"):
        params = {
            "eventlist": kind,
            "alertlevel": "Green;Orange;Red",
            "fromdate": str(today - timedelta(days=21)),
            "todate": str(today),
        }
        events = get(base + "events/geteventlist/SEARCH", params).json()["features"]
        events = sorted(
            (e["properties"] for e in events),
            key=lambda e: (e["alertlevel"] != "Green", e["todate"]),
            reverse=True,
        )
        result.extend(events[:18])

    def inspect(e):
        key = e["eventtype"] + str(int(e["eventid"]))
        ids = {
            "eventtype": e["eventtype"],
            "eventid": int(e["eventid"]),
            "episodeid": int(e["episodeid"]),
        }
        # Recheck alert revisions even when the publisher keeps the same episode.
        revision = re.sub(r"[^0-9]", "", e.get("datemodified") or today.isoformat())[
            :14
        ]
        out = cache / f"geometry-{key}-{ids['episodeid']}-{revision}.json"
        if out.exists():
            return json.loads(out.read_bytes())
        raw = get(base + "polygons/getgeometry", ids).json()["features"]
        shapes = []
        for f in raw:
            if f["properties"].get("Class") not in (
                "Poly_Affected",
                "Poly_area",
                "Poly_Green",
                "Poly_Orange",
                "Poly_Red",
                "Poly_Wind",
                "Poly_Wind_64",
                "Poly_Wind_34",
                "Poly_Wind_50",
            ):
                continue
            geo = f["geometry"]
            if geo["type"] == "Polygon":
                shapes.append(geo["coordinates"])
            if geo["type"] == "MultiPolygon":
                shapes.extend(geo["coordinates"])
        cells = hazard_cells(shapes, grids)
        record = None
        if cells:
            # Simplification is only for display. Intersections use the original polygons.
            lines = []
            for poly in sorted(shapes, key=lambda s: len(s[0]), reverse=True)[:4]:
                ring = poly[0]
                line = [
                    [round(y, 4), round(x, 4)]
                    for x, y in ring[:: max(1, len(ring) // 70)]
                ]
                if line[0] != line[-1]:
                    line.append(line[0])
                lines.append(line)
            lat, lon = list(zip(*lines[0]))
            record = {
                "key": key,
                "name": e["name"],
                "code": e.get("iso3"),
                "kind": e["eventtype"],
                "level": e["alertlevel"],
                "start": e["fromdate"][:10],
                "end": e["todate"][:10],
                "lines": lines,
                "cells": cells,
                "lat": round((min(lat) + max(lat)) / 2, 4),
                "lon": round((min(lon) + max(lon)) / 2, 4),
                "url": f"https://www.gdacs.org/report.aspx?eventtype={ids['eventtype']}&eventid={ids['eventid']}&episodeid={ids['episodeid']}",
            }
        out.write_text(json.dumps(record))
        return record

    rows = gather(
        {(e["eventtype"], e["eventid"]): e for e in reversed(result)}.values(),
        inspect,
        3,
    )
    return [r for r in rows if r]


def calendar(today, cache):
    """Read posted dates and apply EIA's holiday exceptions to its weekly cadence."""
    import lxml.html as lh
    import pymupdf

    base = "https://esmis.nal.usda.gov"
    doc = lh.fromstring(
        get(
            base + "/publication/world-agricultural-supply-and-demand-estimates"
        ).content
    )
    link = next(
        url
        for url in doc.xpath('//a[contains(@href,"/wasde")]/@href')
        if url.endswith(".pdf") and url.startswith("/sites/default/release-files/")
    )
    with pymupdf.open(stream=get(base + link).content, filetype="pdf") as book:
        text = " ".join(" ".join(page.get_text().split()) for page in book)
    rows = re.findall(r"In (20\d\d) the WASDE report will be released on ([^.]+)", text)
    dates = [
        str(datetime.strptime(f"{year} {m} {d}", "%Y %b %d").date())
        for year, series in rows
        for m, d in re.findall(r"([A-Z][a-z]{2}) (\d+)", series)
    ]
    require(len(dates) >= 12, "missing USDA release schedule")
    result = {"USDA WASDE": sorted(set(dates))}
    doc = lh.fromstring(
        get(
            "https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm"
        ).content
    )
    dates = []
    for table in doc.xpath("//table"):
        label = table.xpath("preceding::h3[1]")
        if not label:
            continue
        year = re.search(r"20\d\d", label[0].text_content())
        if not year:
            continue
        for row in table.xpath(".//tr[td]"):
            cells = [c.text_content().strip() for c in row.xpath("./td")]
            for cell in cells[1:]:
                if cell and cell.strip("*").isdigit():
                    dates.append(
                        str(
                            datetime.strptime(
                                f"{year[0]} {cells[0]} {cell.strip('*')}", "%Y %B %d"
                            ).date()
                        )
                    )
    require(dates and max(dates) >= str(today), "expired CFTC schedule")
    result["CFTC positions"] = sorted(set(dates))
    for label, weekday, url in [
        (
            "EIA oil inventories",
            2,
            "https://www.eia.gov/petroleum/supply/weekly/schedule.php",
        ),
        ("EIA gas storage", 3, "https://ir.eia.gov/ngs/schedule.html"),
    ]:
        doc = lh.fromstring(get(url).content)
        exceptions = {}
        for cell in doc.xpath("//table//tr/td[1]"):
            m = re.search(r"[A-Z][a-z]+ \d+, 20\d\d", cell.text_content())
            if m:
                d = datetime.strptime(m[0], "%B %d, %Y").date()
                # Exceptions can cross a weekend. Use the closest scheduled day.
                exceptions[d + timedelta(days=(weekday - d.weekday() + 3) % 7 - 3)] = d
        require(
            exceptions and max(exceptions).year >= today.year, "missing EIA calendar"
        )
        dates = [today + timedelta(days=i) for i in range(-3, 92)]
        result[label] = sorted(
            {str(exceptions.get(d, d)) for d in dates if d.weekday() == weekday}
        )
    return result
