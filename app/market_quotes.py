"""Read-only continuous futures series for the local Markets explorer."""
import json
import math
import time
from datetime import date, datetime, timezone
from pathlib import Path
from threading import Lock
from zoneinfo import ZoneInfo

import requests

# Never forward user input to a provider. The two Chinese series are daily closes.
SYMBOLS = {"sugar":"SB", "coffee":"KC", "cocoa":"CC", "rice":"ZR", "soybeans":"ZS",
           "wheat":"ZW", "cotton":"CT", "oil":"BZ", "gas":"NG", "copper":"HG",
           "palm":"P0", "lithium":"LC0"}
ARCHIVE = Path(__file__).parent / "data" / "markets"
_CACHE = {}
_LOCKS = {slug: Lock() for slug in SYMBOLS}


def parse(symbol, raw):
    if symbol.endswith("0"):
        # Sina JSONP. Parse only the array as JSON, never execute the wrapper.
        items = json.loads(raw[raw.index("["):raw.rindex("]")+1])
        rows = [(date.fromisoformat(p["d"]).isoformat(), float(p["c"])) for p in items]
        stamp = None
    else:
        data = json.loads(raw)["chart"]["result"][0]
        meta = data["meta"]
        if meta["symbol"] != symbol+"=F":
            raise ValueError("Unexpected contract")
        zone = ZoneInfo("America/New_York")
        rows = [(datetime.fromtimestamp(ts, zone).date().isoformat(), float(value))
                for ts, value in zip(data["timestamp"], data["indicators"]["quote"][0]["close"])
                if value is not None]
        # The last daily bar may still be trading.
        when = datetime.fromtimestamp(meta["regularMarketTime"], timezone.utc)
        stamp = when.isoformat()
        rows.append((when.astimezone(zone).date().isoformat(), float(meta["regularMarketPrice"])))
    prices = sorted({d:round(v,5) for d,v in rows if d >= "2022-01-01" and math.isfinite(v) and v > 0}.items())
    if len(prices) < 2:
        raise ValueError("Insufficient quotes")
    return dict(points=prices, asOf=stamp, symbol=symbol, fetched=datetime.now(timezone.utc).isoformat())


def fetch(symbol):
    if symbol.endswith("0"):
        url = ("https://stock2.finance.sina.com.cn/futures/api/jsonp.php/var%20_data=/"
               "InnerFuturesNewService.getDailyKLine?symbol="+symbol)
    else:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}=F?range=5y&interval=1d"
    response = requests.get(url, headers={"User-Agent":"Mozilla/5.0"}, timeout=(3, 7))
    response.raise_for_status()
    return parse(symbol, response.text)


def quote(slug):
    with _LOCKS[slug]:
        until, prior = _CACHE.get(slug, (0, None))
        if time.monotonic() < until:
            return prior
        if not prior:
            file = ARCHIVE / (slug+".json")
            if file.is_file():
                prior = json.loads(file.read_bytes())
        try:
            series = fetch(SYMBOLS[slug])
            if prior and series["points"][-1][0] < prior["points"][-1][0]:
                raise ValueError("Outdated response")
            if prior:
                # Keep old event windows when the provider's rolling range moves.
                history = dict(prior["points"])
                history.update(series["points"])
                series["points"] = sorted(history.items())
            result = dict(series, cached=False)
        except (requests.RequestException, ValueError, TypeError, AttributeError, KeyError, IndexError, OverflowError):
            result = dict(prior, cached=True) if prior else None
        _CACHE[slug] = (time.monotonic()+90, result)
        return result
