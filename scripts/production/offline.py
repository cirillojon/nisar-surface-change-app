"""Exercise four real synchronous workers in an offline disposable image.

Only the catalog and Earthdata calculation are fixtures. Locks, jobs, data
loading, the database and HTTP handling all use the production code.
"""
import json
import os
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

from app import create_app, nisar, profiles

API = "http://127.0.0.1:8880/api/"
STARTS = Path("/tmp/profile-starts")
SEARCHES = Path("/tmp/catalog-starts")


def catalog_fixture(bbox, start, end, product, limit):
    if bbox[0] == -12:
        if product == "GOFF":
            time.sleep(nisar.COVERAGE_DEADLINE_SECONDS + 5)
        return {"hits": 0, "granules": []}
    with SEARCHES.open("a") as stream:
        stream.write(f"{os.getpid()} {product}\n")
    time.sleep(1.65)
    raise nisar.NisarSearchError("Catalog unavailable for this test")


def compute_fixture(line, progress, **kwargs):
    pid = profiles.profile_id(line)
    with STARTS.open("a") as stream:
        stream.write(f"{pid} {os.getpid()}\n")
    progress(stage="fixture")
    time.sleep(0.15)
    return {"id": pid, "line": line}


def call(path, body=None, expected=(200,)):
    before = time.monotonic()
    response = requests.request("GET" if body is None else "POST", API + path, json=body, timeout=25)
    elapsed = time.monotonic() - before
    assert response.status_code in expected, (path, response.status_code, response.text[:300])
    assert response.headers["X-Request-ID"]
    return response.json(), elapsed


def outage(pool, count):
    SEARCHES.write_text("")
    checks = [pool.submit(call, f"coverage-check?bbox={i},1,{i+1},2", None, (503,)) for i in range(count)]
    deadline = time.monotonic() + 1.5
    while len(SEARCHES.read_text().splitlines()) < 12:
        assert time.monotonic() < deadline, "Expected three parallel coverage checks"
        time.sleep(0.01)
    probes = {p: pool.submit(call, p) for p in ("health", "sites", "stories", "nisar/products")}
    elapsed = {name: round(task.result()[1], 4) for name, task in probes.items()}
    assert max(elapsed.values()) < 5, elapsed
    for task in checks:
        data, seconds = task.result()
        assert data["status"] == "unavailable" and "unavailable" in data["summary"].lower()
        assert len(data["products"]) == 4 and all(p.get("error") for p in data["products"])
        assert seconds < 5, seconds
    starts = SEARCHES.read_text().splitlines()
    assert len(starts) == 12 and len({s.split()[0] for s in starts}) == 3, starts
    return {"requests": count, "searches": len(starts), "probe_seconds": elapsed}


def profile_race(pool):
    ids = {}
    for i in range(24):
        line = [[-120, i], [-119.9, i]]
        jobs = [pool.submit(call, "nisar/profiles", {"line": line}, (200, 202)) for _ in range(4)]
        replies = [job.result()[0] for job in jobs]
        assert len({r["id"] for r in replies}) == 1 and all(r["state"] != "error" for r in replies)
        ids[replies[0]["id"]] = line
        time.sleep(0.04)
    assert len(ids) == 24
    deadline = time.monotonic() + 10
    for pid, line in ids.items():
        while True:
            state, _ = call("nisar/profiles/" + pid)
            if state["state"] == "done":
                assert state["result"] == {"id": pid, "line": line}
                break
            assert state["state"] != "error" and time.monotonic() < deadline, state
            time.sleep(0.05)
    starts = [s.split() for s in STARTS.read_text().splitlines()]
    assert Counter(pid for pid, _ in starts) == Counter(ids.keys()), starts
    workers = {worker for _, worker in starts}
    assert len(workers) > 1, "Duplicate checks must span multiple workers"
    return {"posts": 96, "unique_lines": len(ids), "computations": len(starts), "workers": len(workers)}


def partial_timeout():
    data, elapsed = call("coverage-check?bbox=-12,0,-11,1")
    assert data["status"] == "partial" and "GOFF" in data["summary"]
    assert [p["product"] for p in data["products"] if "error" in p] == ["GOFF"]
    # The slow query is still running. A blocking executor shutdown would
    # instead take 20 seconds and hold up the entire response.
    assert 14.5 < elapsed < 17, elapsed
    return {"seconds": round(elapsed, 3), "status": data["status"]}


def main():
    for command in (["db", "upgrade"], ["nisar", "check-schema"], ["nisar", "load", "--force"]):
        subprocess.run(["flask", *command], check=True, stdout=sys.stderr)
    proc = subprocess.Popen(["gunicorn", "--preload", "--workers", "4", "--timeout", "90",
                             "--bind", "127.0.0.1:8880", "offline:app"], stdout=sys.stderr)
    try:
        for _ in range(100):
            try:
                if call("health")[0]["site_count"]:
                    break
            except requests.ConnectionError:
                pass
            time.sleep(0.1)
        else:
            raise RuntimeError("Gunicorn did not start with loaded sites")
        time.sleep(0.5)
        with ThreadPoolExecutor(max_workers=12) as pool:
            report = {"outages": [outage(pool, n) for n in (4, 8)]}
            report["profiles"] = profile_race(pool)
            report["partial"] = partial_timeout()
        print(json.dumps(report))
    finally:
        proc.terminate()
        proc.wait(timeout=15)


if __name__ == "__main__":
    main()
else:
    app = create_app(preload=True)
    nisar.search_granules = catalog_fixture
    profiles.earthdata_token = lambda: "test-only"
    profiles.compute = compute_fixture
