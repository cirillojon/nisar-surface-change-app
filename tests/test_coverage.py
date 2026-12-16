"""Both coverage routes and the tool used by MCP, with no network calls."""
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest

from app import nisar, stories
from app.file_lock import release_lock
from tests.test_nisar import _FakeResponse


@pytest.fixture(autouse=True)
def isolated_slots(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WEB_CONCURRENCY", "4")


@pytest.mark.parametrize("invalid", [
    {"errors": ["catalog unavailable"]},
    {"feed": {"entry": [None]}},
    {"feed": {"entry": [{}]}},
    {"feed": {"entry": [{"time_start": "not a date"}]}},
])
def test_bad_catalog_data_is_not_cached_as_empty_coverage(client, monkeypatch, invalid):
    monkeypatch.setattr(nisar.requests, "get", lambda *a, **kw: _FakeResponse(invalid))
    path = "/api/coverage-check?bbox=0,0,1,1"
    assert client.get(path).status_code == 503
    monkeypatch.setattr(nisar.requests, "get", lambda *a, **kw: _FakeResponse({"feed": {"entry": []}}, "0"))
    assert client.get(path).get_json()["status"] == "complete"


@pytest.mark.parametrize("fail_at", [1, 2])
def test_search_startup_failure_releases_slot(client, monkeypatch, fail_at):
    monkeypatch.setenv("WEB_CONCURRENCY", "2")
    original = threading.Thread.start
    attempts = 0
    called = []

    def search(*args, product, **kwargs):
        called.append(product)
        return {"hits": 0, "granules": []}

    def fail(thread):
        nonlocal attempts
        attempts += 1
        if attempts == fail_at:
            raise RuntimeError("private details")
        return original(thread)

    monkeypatch.setattr(nisar, "search_granules", search)
    with monkeypatch.context() as patch:
        patch.setattr(threading.Thread, "start", fail)
        response = client.get("/api/coverage-check?bbox=0,0,1,1")
        assert response.status_code == (503 if fail_at == 1 else 200)
        assert response.get_json()["status"] == ("unavailable" if fail_at == 1 else "partial")
        assert b"private details" not in response.data
        assert called == list(stories.COVERAGE_PRODUCTS[:fail_at - 1])
    assert client.get("/api/coverage-check?bbox=0,0,1,1").status_code == 200


@pytest.mark.parametrize("failed,has_data,status", [
    (stories.COVERAGE_PRODUCTS, False, "unavailable"),
    (("GOFF",), False, "partial"),
    (("GOFF",), True, "partial"),
    ((), False, "complete"),
    ((), True, "complete"),
])
def test_coverage_evidence_is_consistent_for_rest_and_tools(client, monkeypatch, failed, has_data, status):
    def search(*args, product, **kwargs):
        if product in failed:
            raise nisar.NisarSearchError("Catalog failure")
        entries = [{"start": "2026-06-01T00:00:00Z"}] if product == "GCOV" and has_data else []
        return {"hits": len(entries), "granules": entries}

    monkeypatch.setattr(nisar, "search_granules", search)
    rest = client.get("/api/coverage-check?bbox=0,0,1,1&end=2026-11-01")
    tool = client.post("/api/tools/coverage_check", json={"bbox": [0, 0, 1, 1], "end": "2026-11-01"})
    assert rest.status_code == tool.status_code == (503 if status == "unavailable" else 200)
    data = rest.get_json()
    assert tool.get_json()["result"] == data
    assert data["status"] == status
    assert [p["product"] for p in data["products"]] == list(stories.COVERAGE_PRODUCTS)
    assert [p["product"] for p in data["products"] if "error" in p] == list(failed)
    assert ("No NISAR passes" in data["summary"]) == (not failed and not has_data)
    if status == "unavailable":
        # The MCP client uses the non-200 response and top-level error.
        assert tool.get_json()["error"] == data["error"] == data["summary"]
        assert "unavailable" in data["summary"]
    if status == "partial":
        assert "Partial" in data["summary"] and "GOFF" in data["summary"]
    if has_data:
        assert "GCOV" in data["summary"]


@pytest.mark.parametrize("workers", ["4", ""])  # bin/start defaults empty to four
def test_all_routes_share_capacity_and_leave_room_for_other_requests(client, monkeypatch, workers):
    monkeypatch.setenv("WEB_CONCURRENCY", workers)
    calls = []
    started, stop = threading.Event(), threading.Event()

    def slow(*args, product, **kwargs):
        calls.append(product)
        if len(calls) == 3 * len(stories.COVERAGE_PRODUCTS):
            started.set()
        stop.wait(5)
        return {"hits": 0, "granules": []}

    monkeypatch.setattr(nisar, "search_granules", slow)
    day = date(2026, 11, 1)
    with ThreadPoolExecutor(max_workers=3) as pool:
        admitted = [pool.submit(stories.coverage_check, [i, 0, i + 1, 1], day, day) for i in range(3)]
        try:
            assert started.wait(2), "All products should start in parallel"
            for route in ("coverage-check", "nisar/coverage"):
                response = client.get(f"/api/{route}?bbox=0,0,1,1")
                assert response.status_code == 503
                assert response.get_json()["status"] == "unavailable"
            assert client.post("/api/tools/coverage_check", json={"bbox": [0, 0, 1, 1]}).status_code == 503
            assert client.get("/api/health").status_code == 200
            assert len(calls) == 12
        finally:
            stop.set()
        assert all(f.result()["status"] == "complete" for f in admitted)
    assert client.get("/api/nisar/coverage?bbox=0,0,1,1").status_code == 200


def test_deadline_keeps_fast_results_and_bounds_unfinished_work(client, monkeypatch):
    monkeypatch.setenv("WEB_CONCURRENCY", "2")  # one coverage slot
    monkeypatch.setattr(nisar, "COVERAGE_DEADLINE_SECONDS", 0.15)
    stop = threading.Event()

    def slow(*args, product, **kwargs):
        if product == "GOFF":
            stop.wait(5)
        return {"hits": 0, "granules": []}

    monkeypatch.setattr(nisar, "search_granules", slow)
    try:
        before = time.monotonic()
        body = client.get("/api/coverage-check?bbox=0,0,1,1").get_json()
        assert time.monotonic() - before < 2
        assert body["status"] == "partial"
        assert [p["product"] for p in body["products"] if "error" in p] == ["GOFF"]
        # The first request returned, but its HTTP call still owns the slot.
        assert client.get("/api/coverage-check?bbox=0,0,1,1").status_code == 503
    finally:
        stop.set()
    deadline = time.monotonic() + 2
    while (handle := nisar._coverage_slot()) is None:
        assert time.monotonic() < deadline, "Slot leaked after a timed-out lookup"
        time.sleep(0.01)
    release_lock(handle)
    assert client.get("/api/coverage-check?bbox=0,0,1,1").get_json()["status"] == "complete"
