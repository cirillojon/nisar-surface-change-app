"""Compare the running image with its bundled scientific data and exports."""
import base64
import calendar
import csv
import io
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
import requests
from PIL import Image

DATA = Path("/app/app/data")
API = "http://127.0.0.1:8880"


def fetch(path, args=None):
    assert path.startswith("/api/")
    response = requests.request("GET" if args is None else "POST", API + path, json=args, timeout=20)
    response.raise_for_status()
    assert response.headers["X-Request-ID"]
    return response


def get(path):
    return fetch("/api/" + path).json()


def tool(name, arguments):
    result = fetch("/api/tools/" + name, arguments).json()
    assert result["tool"] == name
    return result["result"]


def check_sites():
    source = json.loads((DATA / "nisar_observations.json").read_text())["sites"]
    sites = get("sites?limit=500")["sites"]
    assert sites and {s["slug"] for s in sites} == set(source)
    scenes = observations = 0
    for row in sites:
        slug = row["slug"]
        url = f"sites/{row['id']}"
        site = get(url)
        chain = get(url + "/chain")
        assert chain["available"] and chain["site_slug"] == site["slug"] == slug, slug
        records = source[slug]["scenes"]
        dates = [p["date"] for p in site["scenes"]]
        assert sorted(set(dates)) == dates == [p["date"] for p in records], slug
        assert (dates[0], dates[-1], len(dates)) == (row["first_date"], row["last_date"], row["scene_count"]), slug
        values = sorted((o["observed_on"], o["metric"], o["value"]) for o in site["observations"])
        expected = sorted((s["date"], k, v) for s in records for k, v in s["values"].items())
        assert values == expected, slug
        for day, metric, value in values:
            assert np.isfinite(value), (slug, day, metric)
            if metric.endswith("_pct"):
                assert 0 <= value <= 100, (slug, day, metric)
            if metric == "coherence":
                assert 0 <= value <= 1, (slug, day, metric)
        text = fetch(f"/api/stories/{slug}/series.csv").content.decode()
        rows = list(csv.DictReader(io.StringIO(text)))
        ids = {s["date"]: s.get("granule_id") or "" for s in records}
        assert all(r["site"] == slug and r["granule_id"] == ids[r["date"]] for r in rows), slug
        exported = sorted((r["date"], r["metric"], float(r["value"]), r["unit"]) for r in rows)
        assert exported == sorted((o["observed_on"], o["metric"], round(o["value"], 4), o["unit"])
                                  for o in site["observations"]), slug
        scenes += len(dates)
        observations += len(values)
    return {"sites": len(sites), "scenes": scenes, "observations": observations}


def check_stories():
    stories = get("stories")["stories"]
    curated = json.loads((DATA / "stories.json").read_text())["stories"]
    assert {s["slug"] for s in stories if s["origin"] == "curated"} == {s["slug"] for s in curated}
    findings = 0
    for row in stories:
        slug = row["slug"]
        assert get("stories/" + slug)["title"] == row["title"]
        default = get("findings/" + slug)
        moments = [m["index"] for m in default["moments"]] or [None]
        for index in moments:
            finding = get(f"findings/{slug}?moment={index}") if index is not None else default
            links = finding["links"]
            assert fetch(links["api"]).json() == finding, (slug, index, "REST")
            assert tool(links["mcp"]["tool"], links["mcp"]["arguments"]) == finding, (slug, index, "tool")
            feature = fetch(links["geojson"]).json()["features"][0]
            assert feature["properties"]["moment"] == index
            for field in ("claim", "site", "story", "confidence", "evidence", "citation"):
                assert feature["properties"][field] == finding[field], (slug, index, field)
            west, south, east, north = finding["site"]["bbox"]
            ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
            assert west < east and south < north and feature["geometry"]["coordinates"] == [ring], slug
            findings += 1
    assert tool("search_docs", {"query": "backscatter"})["results"], "Missing documentation index"
    return {"stories": len(stories), "findings": findings}


def check_images():
    directory = DATA / "scenes"
    paths = {p.relative_to(directory).as_posix() for p in directory.rglob("*")
             if p.suffix in {".webp", ".jpg", ".png"}}
    gallery = get("landchange")
    for place in [*gallery["sites"], *gallery.get("imagery", {}).values()]:
        assert place.get("passes") or place["status"] == "not_visible", place["slug"]
        for frame in place.get("passes", []):
            for layer in ("image", "hh"):
                assert frame[layer] in paths and frame[layer + "_url"] == "/api/scenes/" + frame[layer]

    def check_image(path):
        response = fetch("/api/scenes/" + path)
        assert response.headers["Content-Type"].startswith("image/") and response.content == (directory / path).read_bytes(), path
        with Image.open(io.BytesIO(response.content)) as image:
            image.load()
            assert image.width and image.height

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(check_image, sorted(paths)))
    return {"images": len(paths)}


def check_grids():
    """Reconstruct counts, shares, time since last pass and revisit from the NPZ."""
    info = get("nisar/coverage-map")
    grids = cells = 0
    with np.load(DATA / "coverage_map.npz") as archive:
        meta = json.loads(str(archive["meta"]))
        assert info["months"] == meta["months"]
        assert {p["id"] for p in info["products"]} == set(meta["products"])
        assert {m["id"] for m in info["metrics"]} == {"passes", "ascending_pct", "days_since", "days_per_pass"}
        assert set(info["windows"]) == {"month", "cumulative"}
        generated = date.fromisoformat(meta["generated_at"][:10])
        beginning = date.fromisoformat(meta["months"][0] + "-01")
        for product in meta["products"]:
            counts = archive[product + "_passes"].astype(np.int64)
            asc = archive[product + "_asc"].astype(np.int64)
            last = archive[product + "_last"]
            assert (asc <= counts).all() and np.array_equal(last > 0, counts > 0), product
            latest = np.zeros((180, 360), dtype=np.int64)
            for i, month in enumerate(meta["months"]):
                first = date.fromisoformat(month + "-01")
                end = min(generated, first.replace(day=calendar.monthrange(first.year, first.month)[1]))
                seen = last[i] > 0
                latest[seen] = first.toordinal() - 1 + last[i][seen].astype(np.int64)
                assert (latest <= end.toordinal()).all(), (product, month)
                for window in ("month", "cumulative"):
                    start = beginning if window == "cumulative" else first
                    n = counts[:i + 1].sum(axis=0) if window == "cumulative" else counts[i]
                    a = asc[:i + 1].sum(axis=0) if window == "cumulative" else asc[i]
                    metrics = {
                        "passes": (n, 1),
                        "ascending_pct": (100.0 * a / np.maximum(n, 1), 1),
                        "days_per_pass": (((end - start).days + 1) / np.maximum(n, 1), 0.1),
                        "days_since": (end.toordinal() - latest, 1),
                    }
                    for metric, (expected, scale) in metrics.items():
                        key = f"product={product}&month={month}&metric={metric}&window={window}"
                        grid = get("nisar/coverage-map/grid?" + key)
                        assert (grid["product"], grid["month"], grid["metric"], grid["window"]) == (product, month, metric, window)
                        assert grid["start"] == start.isoformat() and grid["end"] == end.isoformat(), key
                        assert (grid["height"], grid["width"], grid["scale"]) == (180, 360, scale), key
                        raw = np.frombuffer(base64.b64decode(grid["values"], validate=True), dtype="<u2").reshape(180, 360)
                        valid = latest > 0 if metric == "days_since" else n > 0
                        assert np.array_equal(raw != grid["nodata"], valid), key
                        assert valid.sum() == grid["stats"]["cells"], key
                        assert np.array_equal(raw[valid], np.rint(expected[valid] / scale)), key
                        grids += 1
                        cells += raw.size
    return {"grids": grids, "cells": cells}


if __name__ == "__main__":
    print(json.dumps({**check_sites(), **check_stories(), **check_images(), **check_grids()}))
