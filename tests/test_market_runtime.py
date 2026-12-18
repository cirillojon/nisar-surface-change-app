"""Production snapshots must survive outages, restarts and independent web workers."""
import gzip
import json
import os
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

from app import market_quotes

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import market_pilot as pilot
import market_worker as worker

sys.path.pop(0)


def test_volume_routes_are_opt_in_and_allowlisted(client, tmp_path, monkeypatch):
    monkeypatch.delenv("MARKETS_DIR", raising=False)
    assert client.get("/api/markets/feed.json").status_code == 404
    monkeypatch.setenv("MARKETS_DIR", str(tmp_path))
    monkeypatch.delenv("MARKETS_STREAM", raising=False)
    assert client.get("/api/pilot/board").status_code == 404
    monkeypatch.setenv("MARKETS_STREAM", "1")
    for name in ("archive", "position", "feed", "cache"):
        assert client.get("/api/pilot/" + name).status_code == 404
        assert client.get("/api/markets/" + name + ".json").status_code == (
            503 if name == "feed" else 404
        )
    assert client.get("/api/pilot/board").status_code == 503
    path = tmp_path / "pilot/board.json"
    worker.refresh.publish({"quotes": {}}, [path])
    assert client.get("/api/pilot/board").cache_control.no_store
    os.utime(path, (1, 1))
    assert client.get("/api/pilot/board").status_code == 503
    assert client.get("/api/health").status_code == 200


def test_volume_seed_and_conditional_reads(client, tmp_path, monkeypatch):
    monkeypatch.setenv("MARKETS_DIR", str(tmp_path))
    worker.seed(tmp_path)
    url = "/api/markets/desk.json"
    original = client.get(url)
    assert original.json["sources"]["river"]
    headers = {"If-None-Match": original.headers["ETag"]}
    assert client.get(url, headers=headers).status_code == 304
    replacement = original.json
    replacement["sources"]["river"]["failed"] = True
    replacement["data"]["river"] = {"reading": 3}
    worker.refresh.publish(replacement, [tmp_path / "desk.json"])
    worker.seed(tmp_path)
    assert client.get(url, headers=headers).json == replacement
    compressed = client.get(url, headers={"Accept-Encoding": "gzip"})
    assert json.loads(gzip.decompress(compressed.data)) == replacement
    status = client.get("/api/markets/status").json
    assert status["sourceCount"] == len(worker.SCHEDULE)
    assert "river" in status["failed"]


def test_scheduler_keeps_previous_values_on_timeout_and_runs_next_source(tmp_path, monkeypatch):
    monkeypatch.setattr(worker, "SCHEDULE", {"gdelt": 1, "river": 1, "cash": 12})
    previous = {"gdelt": ["news"]}
    now = datetime.now(UTC).isoformat()
    worker.refresh.publish({"data": previous, "sources": {}}, [tmp_path / "desk.json"])
    worker.refresh.publish({"sources": {"cash": {"hours": 12, "checked": now}}}, [tmp_path / "feed.json"])
    worker.refresh.publish({"sources": {}}, [tmp_path / "universe.json"])
    ran = []

    def run(command, check, timeout):
        ran.append(command[-1])
        if command[-1] == "gdelt":
            raise subprocess.TimeoutExpired(command, timeout)

    monkeypatch.setattr(worker.subprocess, "run", run)
    worker.run_due(tmp_path)
    assert ran == ["gdelt", "river"]
    doc = json.loads((tmp_path / "desk.json").read_bytes())
    assert doc["sources"]["gdelt"]["failed"] and doc["data"] == previous
    assert (tmp_path / "scheduler").exists()


def test_failed_quote_uses_updated_volume_across_processes(tmp_path, monkeypatch):
    monkeypatch.setattr(market_quotes, "ARCHIVE", tmp_path)
    monkeypatch.setattr(market_quotes, "_CACHE", {})
    def outage(_):
        raise market_quotes.requests.Timeout()
    monkeypatch.setattr(market_quotes, "fetch", outage)
    previous = market_quotes.quote("sugar")
    assert previous["cached"]
    updated = dict(previous, points=previous["points"] + [["2030-01-02", 21.5]])
    worker.refresh.publish(updated, [tmp_path / "sugar.json"])
    market_quotes._CACHE["sugar"] = (0, previous)
    assert market_quotes.quote("sugar")["points"][-1] == ["2030-01-02", 21.5]


def test_cold_backfill_paces_weighted_requests(monkeypatch):
    clock = [0]
    monkeypatch.setattr(pilot, "_requests", pilot.deque())
    monkeypatch.setattr(pilot.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(pilot.time, "sleep", lambda duration: clock.__setitem__(0, clock[0] + duration))
    for _ in range(29):
        pilot.reserve("candleSnapshot", {"req": {"startTime": 0, "endTime": 88 * 24 * pilot.HOUR}})
    assert clock[0] == 61
