"""Refresh the local Markets bundle independently of the frontend build.
From the repo root: python scripts/market_refresh.py [--watch] [--only cash ...]
"""

import argparse
import json
import os
import sys
import tempfile
import time
import traceback
from datetime import UTC, datetime, timedelta
from pathlib import Path

import market_context as ctx
import market_desk as desk
import market_feeds as feeds
import market_geography as geography
import market_universe as universe

ANNUAL = ("energy", "minerals", "crops")

SEED = Path("frontend/public/markets")
VOLUME = Path(os.environ["MARKETS_DIR"]) if os.getenv("MARKETS_DIR") else None
PUBLIC = (VOLUME or SEED) / "feed.json"
DIST = Path("frontend/dist/markets/feed.json")
CACHE = VOLUME / "cache" if VOLUME else Path(".cache/market-feeds")
# Polling intervals (hours), not claims about upstream latency.
EVERY = {
    **{key: 720 for key in ANNUAL},
    "quotes": 12,
    "calendar": 24,
    "hazards": 6,
    "forecast": 6,
    "cash": 12,
    "storage": 12,
    "pipes": 24,
    "ports": 24,
    "maritime": 24,
    "shipments": 24,
    "progress": 24,
    "releases": 24,
    "economics": 24,
    "positioning": 12,
    "conditions": 24,
    "greenness": 72,
    "mills_now": 72,
    "retail": 168,
    "fields": 168,
    "mining": 168,
    "crude": 168,
    "supply": 168,
    "seasons": 720,
    "trade": 720,
}
BASE = {
    "conditions": ctx.weather,
    "ports": ctx.logistics,
    "economics": ctx.economics,
    "positioning": ctx.positioning,
    "supply": ctx.supply,
    "seasons": ctx.seasons,
    "trade": ctx.trade,
}


def refresh_quotes():
    # Reuse the API's allowlist, time zone conversions and history merge. Keep
    # each archive independent so a single stale symbol cannot block the rest.
    sys.path.insert(0, str(Path("app").resolve()))
    try:
        import market_quotes as mq
    finally:
        sys.path.pop(0)
    result = {}
    for slug, symbol in mq.SYMBOLS.items():
        data = mq.quote(slug)
        if (
            data
            and not data["cached"]
            and data["symbol"] == symbol
            and len(data["points"]) > 500
        ):
            publish(
                {k: v for k, v in data.items() if k != "cached"},
                [mq.ARCHIVE / (slug + ".json")],
            )
        else:
            print("Retained quote archive", slug, flush=True)
        if data:
            result[slug] = {
                "day": data["points"][-1][0],
                "price": data["points"][-1][1],
                "previous": data["points"][-2][1],
                "cached": data["cached"],
                "fetched": data["fetched"],
            }
        time.sleep(0.5)
    if not result or all(r["cached"] for r in result.values()):
        raise ValueError("no new quote responses")
    return result


def trade_batch(today, cache):
    """Resume a quota-limited Comtrade batch without exposing partial data."""
    path = cache / "trade-progress.json"
    batch = {"started": today.isoformat(), "completed": {}}
    if path.exists():
        try:
            saved = json.loads(path.read_bytes())
            age = (today - datetime.fromisoformat(saved["started"]).date()).days
            valid = all(
                key in ctx.HS
                and record["year"] == ctx.TRADE_YEAR
                and record["hs"] == ctx.HS[key][0]
                and len(record["buyers"]) == 6
                and all(record["buyers"].values())
                for key, record in saved["completed"].items()
            )
            if valid and 0 <= age < 7 and len(saved["completed"]) < len(ctx.HS):
                batch = saved
        except (KeyError, TypeError, ValueError, AttributeError):
            pass

    def save_progress(key, record):
        record["retrieved"] = today.isoformat()
        batch["completed"][key] = record
        publish(batch, [path])

    ctx.trade(batch["completed"], save_progress)
    path.unlink(missing_ok=True)


SCHEDULE = EVERY | desk.INTERVALS | universe.INTERVALS


def bundle(name):
    if name in universe.INTERVALS:
        return "universe.json"
    return "desk.json" if name in desk.INTERVALS else "feed.json"


def load(name, today, cache):
    if name in universe.INTERVALS:
        return getattr(universe, name)(today, cache)
    ctx.CACHE = cache
    if name in desk.INTERVALS:
        return getattr(desk, name)(today, cache)
    if name == "quotes":
        return refresh_quotes()
    ctx.AS_OF = today
    if name in ANNUAL:
        with tempfile.TemporaryDirectory(dir=cache) as temp:
            return geography.collect(name, Path(temp), ctx.AREAS)
    if name not in BASE:
        return getattr(feeds, name)(today, cache)
    # Old builders use file-based caches. Always use a new directory so we
    # cannot mistake a cached input for a successful refresh.
    with tempfile.TemporaryDirectory(dir=cache) as temp:
        ctx.CACHE = ctx.DEST = Path(temp)
        ctx.TRADE_YEAR = max(2024, today.year - 2)
        if name == "trade":
            trade_batch(today, cache)
        elif name == "conditions":
            ctx.weather(cache)
        else:
            BASE[name]()
        return json.loads((Path(temp) / (name + ".json")).read_bytes())


def last_observation(name, data):
    if not data:
        return ""
    if name in desk.INTERVALS:
        return max(desk.observations(name, data).values())
    if name in ("ports", "maritime"):
        return min(r["end"] for r in data)
    if name in ("cash", "mills_now", "releases"):
        return max(r["day"] for r in data)
    if name in ("conditions", "economics"):
        return data["end"]
    if name == "positioning":
        return max(r["day"] for r in data.values())
    if name == "storage":
        return min(r["day"] for r in data.values())
    if name == "shipments":
        return data[0]["days"][-1]
    if name in ("mining", "fields", "retail", "pipes"):
        return max(r["series"][-1][0] for r in data)
    if name == "crude":
        return max(r[-1][0] for r in data.values())
    if name == "greenness":
        return max(r[-1][0] for r in data.values())
    if name == "forecast":
        return data["site0"]["time"][0]
    return ""


def refresh(doc, name, now, loader=load, cache=CACHE):
    state = doc["sources"].setdefault(name, {})
    state.update(checked=now.isoformat(), hours=SCHEDULE[name])
    try:
        data = loader(name, now.date(), cache)
        if not data and name != "hazards":
            raise ValueError("empty feed")
        json.dumps(data, allow_nan=False)
        prior = doc["data"].get(name)
        if not prior and name in BASE:
            prior = json.loads((ctx.ROOT / (name + ".json")).read_bytes())
        if last_observation(name, data) < last_observation(name, prior):
            raise ValueError("older than existing observations")
        if name in ANNUAL:
            fallback = json.loads((ctx.ROOT / "production.json").read_bytes())
            for key, item in data.items():
                old = (prior or {}).get(key, {})
                minimum = old.get(
                    "year",
                    fallback.get("years", {}).get(
                        key, 2025 if name == "minerals" else 2024
                    ),
                )
                if item["year"] < minimum or len(item["values"]) < 0.8 * len(
                    old.get("values", fallback["series"][key])
                ):
                    raise ValueError("incomplete annual totals")
        if name == "trade" and (
            set(data) != set(ctx.HS)
            or any(
                r["reporters"] < 0.9 * prior[key]["reporters"]
                or len(r["buyers"]) != 6
                or any(not pairs for pairs in r["buyers"].values())
                or r["year"] < prior[key].get("year", 2024)
                for key, r in data.items()
            )
        ):
            raise ValueError("incomplete trade coverage")
        if (
            name
            in ("storage", "positioning", "supply", "conditions", "forecast", "seasons")
            and prior
            and set(prior) - set(data)
        ):
            raise ValueError("missing records")
        if name in ("maritime", "ports", "pipes", "fields", "mining") and prior:
            key = "key" if name in ("maritime", "ports", "pipes") else "name"

            def latest(rows):
                return {
                    p[key]: p["end"] if "end" in p else p["series"][-1][0] for p in rows
                }

            new = latest(data)
            if any(new.get(k, "") < v for k, v in latest(prior).items()):
                raise ValueError("missing or older site readings")
        if (
            name == "storage"
            and prior
            and any(data[k]["day"] < v["day"] for k, v in prior.items())
        ):
            raise ValueError("older inventory")
        if name == "supply" and any(
            len(r) != 2
            or not r[-1]["world"][0]
            or r[-1]["year"] < prior[key][-1].get("year", 2026)
            for key, r in data.items()
        ):
            raise ValueError("incomplete PSD")
        if name in desk.INTERVALS:
            through = desk.validate(name, data, prior)
        if name in universe.INTERVALS:
            data = universe.merge(name, data, prior, state)
        elif data != prior and name not in (
            "gdelt",
            "headlines",
            "quotes",
            "forecast",
            "hazards",
        ):
            # Keep the first fetch and subsequent changes. These are local retrieval
            # vintages, never advertised as the original publication timestamp.
            import gzip

            archive = cache / "vintages" / name
            archive.mkdir(parents=True, exist_ok=True)
            payload = gzip.compress(
                json.dumps(
                    {"retrieved": now.isoformat(), "data": data},
                    ensure_ascii=False,
                    allow_nan=False,
                ).encode()
            )
            with (archive / (now.strftime("%Y%m%dT%H%M%S%fZ") + ".json.gz")).open(
                "xb"
            ) as file:
                file.write(payload)
        if name in desk.INTERVALS:
            state["through"] = through
        if data != prior:
            state["changed"] = now.isoformat()
        state.update(success=now.isoformat(), failed=False)
        doc["data"][name] = data
        print("OK", name, last_observation(name, data), flush=True)
        return True
    except Exception:  # noqa: BLE001 - isolate failures from independent publisher parsers
        state["failed"] = True
        print("Retaining previous data:", name, flush=True)
        traceback.print_exc()
        return False


def publish(doc, paths):
    content = (
        json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        + "\n"
    ).encode()
    for path in paths:
        if path.parent == DIST.parent and not path.parent.exists():
            continue
        path.parent.mkdir(exist_ok=True, parents=True)
        temp = path.with_suffix(f".{os.getpid()}.tmp")
        try:
            temp.write_bytes(content)
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def due(status, now):
    if not status.get("checked"):
        return True
    interval = (
        (24 if status["hours"] >= 168 else 1)
        if status.get("failed")
        else status["hours"]
    )
    return now >= datetime.fromisoformat(status["checked"]) + timedelta(hours=interval)


def main():
    schedule = SCHEDULE
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--watch", action="store_true")
    parser.add_argument(
        "--force", action="store_true", help="ignore intervals for the first pass"
    )
    parser.add_argument("--only", nargs="+", choices=list(schedule))
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)

    def read(public):
        return (
            json.loads(public.read_bytes())
            if public.exists()
            else {"version": 1, "data": {}, "sources": {}}
        )

    print(
        "Markets updater",
        os.getpid(),
        datetime.now(UTC).isoformat(),
        flush=True,
    )
    while True:
        ok = True
        for name in args.only or schedule:
            filename = bundle(name)
            public = PUBLIC.with_name(filename)
            dist = DIST.with_name(filename)
            doc = read(public)
            now = datetime.now(UTC)
            status = doc["sources"].get(name, {})
            if args.force or status.get("hours") != schedule[name] or due(status, now):
                ok = refresh(doc, name, now) and ok
                latest = read(public)
                latest["sources"][name] = doc["sources"][name]
                if name in doc["data"] and not doc["sources"][name]["failed"]:
                    latest["data"][name] = doc["data"][name]
                try:
                    publish(latest, [public] if VOLUME else [public, dist])
                except OSError:
                    if not args.watch:
                        raise
                    traceback.print_exc()
                    ok = False
        if not args.watch:
            return 0 if ok else 1
        args.force = False
        time.sleep(900)


if __name__ == "__main__":
    raise SystemExit(main())
