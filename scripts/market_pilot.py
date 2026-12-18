"""Read-only Hyperliquid collector. Serve only the board and bounded history."""

import argparse
import json
import os
import re
import threading
import time
from collections import deque
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import requests
import websocket

ET = ZoneInfo("America/New_York")
ROOT = Path(os.getenv("MARKETS_DIR") or Path(__file__).resolve().parents[1] / ".cache/market-feeds") / "pilot"
ROLL_URL = (
    "https://docs.trade.xyz/perpetuals/specifications-and-schedules/roll-schedules.md"
)
# A new contract requires a reviewed reference and unit, even if a symbol is reused.
TRACK = {
    "xyz": "BRENTOIL CL NATGAS COPPER GOLD SILVER PLATINUM PALLADIUM HO "
    "NVDA TSM INTC MSFT CVX SMH XLE AMD AVGO ASML TSLA GOOGL MU ORCL META AMZN RIVN QCOM AMAT GEV LRCX URNM JP225 KR200 SP500 XYZ100 EUR JPY GBP",
    "para": "2Y 10Y 30Y",
}
FUTURES = {"BRENTOIL": "BZ", "CL": "CL", "NATGAS": "NG", "COPPER": "HG", "HO": "HO"}
MONTHS = "FGHJKMNQUVXZ"
HOUR = 3600000


def now_ms():
    return int(time.time() * 1000)


def save(name, data):
    ROOT.mkdir(exist_ok=True, parents=True)
    path = ROOT / (name + ".json")
    temp = path.with_suffix(".tmp")
    temp.write_text(
        json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf-8"
    )
    temp.replace(path)


def read(name):
    try:
        return json.loads((ROOT / (name + ".json")).read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return {}


def get(url, **params):
    response = requests.get(
        url, params=params, headers={"User-Agent": "Mozilla/5.0"}, timeout=12
    )
    response.raise_for_status()
    return response


# All REST requests run on the collector's main thread. Reserve weight before
# each request, including the additional per-60-candle cost on a cold start.
_requests = deque()


def reserve(kind, args):
    weight = 2 if kind == "l2Book" else 20
    if kind == "candleSnapshot":
        req = args["req"]
        weight += 1 + (req["endTime"] - req["startTime"]) // (60 * HOUR)
    while True:
        now = time.monotonic()
        while _requests and now - _requests[0][0] >= 61:
            _requests.popleft()
        if sum(w for _, w in _requests) + weight <= 1000:
            _requests.append((now, weight))
            return
        time.sleep(61 - (now - _requests[0][0]))


def info(kind, **args):
    reserve(kind, args)
    res = requests.post(
        "https://api.hyperliquid.xyz/info", json={"type": kind, **args}, timeout=12
    )
    res.raise_for_status()
    return res.json()


def schedule(text):
    rows = [
        [v.strip(" \x60") for v in line.split("|")[1:-1]]
        for line in text.splitlines()
        if line.startswith("| ")
    ]
    result = {}
    for row in rows[2:]:
        key = {"WTIOIL": "CL", "DIESEL": "HO"}.get(row[0].split()[0], row[0])
        if key not in FUTURES:
            continue
        for header, rule in zip(rows[0][1:], row[1:]):
            start, end = re.findall(r"\d{4}-\d{2}-\d{2}", header)
            codes = re.findall(r"([FGHJKMNQUVXZ])(\d{1,2})", rule)
            # XYZ's October correction confirms the Nov 2026 copper roll
            # into March. The December cell is blank in the published table.
            if not codes and key == "COPPER" and start[:7] == "2026-12":
                codes = [("H", "27")]
            if not codes:
                continue
            months = [
                f"{2020 + int(y) if len(y) == 1 else 2000 + int(y)}-{MONTHS.index(m) + 1:02d}"
                for m, y in codes
            ]
            result.setdefault(key, {})[start[:7]] = [start, end, months]
    if len(result) < 4:
        raise ValueError("Unsupported reference schedule")
    return result


def reference(rolls, symbol, at):
    # Unknown blend weights and schedule gaps must not imply a single maturity.
    if symbol not in FUTURES:
        return None
    day = at.astimezone(ET).date().isoformat()
    rule = rolls.get(symbol, {}).get(day[:7])
    if not rule:
        return "Unverified month"
    start, end, months = rule
    if day < start or len(months) == 1:
        return months[0]
    if day > end:
        return months[-1]
    return "Roll · " + " → ".join(months)


def catalog():
    venues = info("perpDexs")
    listed = {}
    available = {}
    for dex in venues:
        if not dex or not dex["name"]:
            continue
        name = dex["name"]
        try:
            meta, contexts = info("metaAndAssetCtxs", dex=name)
        except (OSError, ValueError, TypeError):
            if name in TRACK:
                raise
            continue
        available[name] = []
        for asset, ctx in zip(meta["universe"], contexts):
            coin = asset["name"]
            if asset.get("isDelisted") or not coin.startswith(name + ":"):
                continue
            available[name].append(coin)
            if coin.split(":")[1] in TRACK.get(name, "").split():
                listed[coin] = ctx
    return listed, available


def outcomes():
    rows = []
    for item in info("outcomeMeta")["outcomes"]:
        fields = dict(
            v.split(":", 1) for v in item["description"].split("|") if ":" in v
        )
        if item["name"] != "template:binaryPrice" or fields.get("perp") != "xyz:CL":
            continue
        if item["sideSpecs"][0]["name"] != "template:Yes" or "threshold" not in fields:
            continue
        end = datetime.strptime(fields["time"], "%Y%m%d-%H%M").replace(tzinfo=UTC)
        if end.timestamp() > time.time():
            rows.append(
                {
                    "id": item["outcome"],
                    "venue": item["venue"],
                    "end": int(end.timestamp() * 1000),
                    "threshold": fields["threshold"],
                    "rule": fields.get("priceDescription", ""),
                    "seconds": fields.get("seconds"),
                }
            )
    result = []
    for r in sorted(rows, key=lambda x: x["end"])[:4]:
        book = info("l2Book", coin=f"#{r['id']}0")
        bid, ask = book["levels"]
        if bid and ask:
            result.append(
                dict(
                    r, bid=float(bid[0]["px"]), ask=float(ask[0]["px"]), at=book["time"]
                )
            )
    return result


def candles(coin, start, end):
    rows = info(
        "candleSnapshot",
        req={"coin": coin, "interval": "1h", "startTime": start, "endTime": end},
    )
    return [
        [x["t"], float(x["c"]), float(x["v"]), x["n"]]
        for x in rows
        if x["n"] > 0 and float(x["v"]) > 0 and x["T"] < end
    ]


def contract(symbol, month):
    y, m = month.split("-")
    return (
        FUTURES[symbol]
        + MONTHS[int(m) - 1]
        + y[2:]
        + (".CMX" if symbol == "COPPER" else ".NYM")
    )


def finance(symbol):
    response = get(
        "https://query1.finance.yahoo.com/v8/finance/chart/" + symbol,
        interval="1h",
        range="3mo",
        includePrePost="true",
    ).json()["chart"]["result"][0]
    q = response["indicators"]["quote"][0]
    return {
        t * 1000: [o, c]
        for t, o, c, v in zip(response["timestamp"], q["open"], q["close"], q["volume"])
        if o and c and v and v > 0
    }


def replay(symbol, bars, rolls, now, prior):
    """Compare two separate returns. A missing reopening is never forward filled."""
    records = {w["fri"]: w for w in prior if w.get("reopen")}
    prices = {}
    samples = {t: (p, n) for t, p, _, n in bars}
    friday = now.replace(hour=16, minute=0, second=0, microsecond=0)
    friday -= timedelta(days=(friday.weekday() - 4) % 7)
    for i in range(12):
        start = friday - timedelta(weeks=i)
        fri = str(start.date())
        sun = start + timedelta(hours=50)
        t, end = int(start.timestamp() * 1000), int(sun.timestamp() * 1000)
        month = reference(rolls, symbol, start)
        if (
            t not in samples
            or fri in records
            or not re.fullmatch(r"\d{4}-\d{2}", month)
            or month != reference(rolls, symbol, sun)
        ):
            continue
        code = contract(symbol, month)
        if code not in prices:
            try:
                prices[code] = finance(code)
            except (requests.RequestException, KeyError, TypeError, ValueError):
                prices[code] = {}
        daily = prices[code]
        if not daily.get(t):
            continue
        window = [[k, *samples[k]] for k in range(t, end, HOUR) if k in samples]
        if len(window) < 2:
            continue
        reopening = daily.get(end, [None])[0]
        if not reopening and now > sun + timedelta(days=1):
            continue
        records[fri] = {
            "fri": fri,
            "symbol": code,
            "close": round(daily[t][1], 6),
            "reopen": round(reopening, 6) if reopening else None,
            "end": end,
            "bars": window,
        }
    return sorted(records.values(), key=lambda x: x["fri"], reverse=True)[:12]


def histories(listed, rolls, old, full):
    now = datetime.now(ET)
    end = now_ms()
    result = {}
    for coin in listed:
        symbol = coin.split(":")[1]
        prior = old.get(coin, {})
        bars = prior.get("bars", [])
        start = max(bars[-1][0] if bars else 0, end - 24 * 88 * HOUR)
        try:
            fresh = candles(coin, start, end)
            by_time = {b[0]: b for b in bars + fresh if b[0] > end - HOUR * 24 * 89}
            bars = sorted(by_time.values())
            weeks = prior.get("weeks", [])
            if symbol in FUTURES and (
                full or not weeks or now.weekday() in [4, 5, 6, 0]
            ):
                weeks = replay(symbol, bars, rolls, now, weeks)
            result[coin] = {"bars": bars, "weeks": weeks}
        except (OSError, TypeError, KeyError, ValueError, IndexError) as exc:
            print("History unavailable", coin, exc, flush=True)
            result[coin] = prior
        time.sleep(0.15)
    if not any(item.get("bars") for item in result.values()):
        raise ValueError("No usable contract history")
    save("archive", result)
    save(
        "history",
        {k: dict(v, bars=v.get("bars", [])[-24 * 31 :]) for k, v in result.items()},
    )


def update(row, channel, data, stamp):
    if channel == "trades":
        for trade in data:
            if trade["time"] >= row.get("tradeAt", 0):
                row.update(price=float(trade["px"]), tradeAt=trade["time"])
    elif channel == "activeAssetCtx":
        ctx = data["ctx"]
        row.update(
            mark=float(ctx["markPx"]),
            oracle=float(ctx["oraclePx"]),
            funding=float(ctx["funding"]),
            interest=float(ctx["openInterest"]),
            volume=float(ctx["dayNtlVlm"]),
            contextAt=stamp,
        )
    elif channel in ("bbo", "l2Book"):
        if data["time"] < row.get("bookAt", 0):
            return
        bid, ask = (
            data["bbo"]
            if channel == "bbo"
            else [s[0] if s else None for s in data["levels"]]
        )
        row.update(
            bid=float(bid["px"]) if bid else None,
            ask=float(ask["px"]) if ask else None,
            bidSize=float(bid["sz"]) if bid else 0,
            askSize=float(ask["sz"]) if ask else 0,
            bookAt=data["time"],
        )


def stream(state):
    wait = 1
    samples = read("position")
    last_bucket = None
    while True:
        if not state["listed"]:
            time.sleep(1)
            continue
        keys = set(state["listed"])
        ws = None
        try:
            ws = websocket.create_connection("wss://api.hyperliquid.xyz/ws", timeout=12)
            for coin in keys:
                for kind in ("activeAssetCtx", "trades", "bbo"):
                    ws.send(
                        json.dumps(
                            {
                                "method": "subscribe",
                                "subscription": {"type": kind, "coin": coin},
                            }
                        )
                    )
            rows = {coin: {} for coin in keys}
            published = ping = time.monotonic()
            while keys == set(state["listed"]):
                message = json.loads(ws.recv())
                channel, data = message["channel"], message.get("data")
                if channel == "error":
                    raise ValueError(str(data)[:140])
                if channel in ("trades", "activeAssetCtx", "bbo") and data:
                    coin = (data[0] if channel == "trades" else data)["coin"]
                    update(rows[coin], channel, data, now_ms())
                if time.monotonic() - ping > 25:
                    ws.send('{"method":"ping"}')
                    ping = time.monotonic()
                if time.monotonic() - published >= 2:
                    stamp = now_ms()
                    now = datetime.now(ET)
                    board = {
                        coin: dict(
                            r, month=reference(state["rolls"], coin.split(":")[1], now)
                        )
                        for coin, r in rows.items()
                    }
                    bucket = stamp // 300000
                    if last_bucket != bucket and all(
                        "interest" in r for r in rows.values()
                    ):
                        for key, row in rows.items():
                            values = samples.get(key, [])
                            samples[key] = [v for v in values if v[0] < bucket][
                                -2015:
                            ] + [[bucket, row["interest"], row["funding"]]]
                        save("position", samples)
                        last_bucket = bucket
                    for key, row in board.items():
                        row["position"] = samples.get(key, [])[-24:]
                    save(
                        "board",
                        {
                            "asOf": stamp,
                            "verified": state["verified"],
                            "quotes": board,
                            "outcomes": state["outcomes"],
                            "available": state["available"],
                        },
                    )
                    published = time.monotonic()
                    wait = 1
        except (
            websocket.WebSocketException,
            OSError,
            KeyError,
            TypeError,
            ValueError,
            IndexError,
        ) as exc:
            print("Stream reconnect", exc, flush=True)
            time.sleep(wait)
            wait = min(wait * 2, 60)
        finally:
            if ws:
                ws.close()


def collect(once):
    state = {"listed": {}, "rolls": {}, "outcomes": [], "verified": 0, "available": {}}
    if not once:
        socket = threading.Thread(target=stream, args=(state,), daemon=True)
        socket.start()
    last_hour = None
    last_day = roll_day = None
    while True:
        if not once and not socket.is_alive():
            raise RuntimeError("Market stream stopped")
        try:
            listed, available = catalog()
            if not listed:
                raise ValueError("No tracked contracts")
            state.update(listed=listed, available=available, verified=now_ms())
            now = datetime.now(ET)
            refresh_rolls = roll_day != now.date()
            if refresh_rolls:
                try:
                    state["rolls"] = schedule(get(ROLL_URL).text)
                    roll_day = now.date()
                except (OSError, KeyError, TypeError, ValueError, IndexError) as exc:
                    state["rolls"] = {}
                    print("Reference months unverified", exc, flush=True)
            print(now.isoformat(), len(listed), "tracked", flush=True)
            if (
                now.hour != last_hour or last_day != now.date()
                or (refresh_rolls and roll_day == now.date())
            ):
                histories(
                    listed, state["rolls"], read("archive"), last_day != now.date() or refresh_rolls
                )
                last_day, last_hour = now.date(), now.hour
            if once:
                return
            state["outcomes"] = outcomes()
        except (OSError, KeyError, TypeError, ValueError, IndexError) as exc:
            if once:
                raise
            print("Refresh deferred", exc, flush=True)
        time.sleep(180)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--once", action="store_true", help="Backfill historical observations only"
    )
    collect(parser.parse_args().once)
