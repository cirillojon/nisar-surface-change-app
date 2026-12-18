"""Offline checks for the local importer. No remote calls or real cache writes."""

import json
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import market_feeds as feeds
import market_refresh as updater

sys.path.pop(0)

NOW = datetime(2026, 12, 16, tzinfo=UTC)


@pytest.mark.parametrize(
    "value",
    [
        None,
        [],
        [{"day": "2026-12-14"}],
        [{"day": "2026-12-16", "v": float("nan")}],
        TimeoutError(),
    ],
)
def test_refresh_never_replaces_good_readings_with_invalid_or_older_records(
    value, tmp_path
):
    def load(*args):
        if isinstance(value, Exception):
            raise value
        return value

    old = [{"day": "2026-12-15", "price": 102}]
    doc = {
        "sources": {"cash": {"success": "2026-12-15T00:00:00+00:00"}},
        "data": {"cash": old},
    }
    assert not updater.refresh(doc, "cash", NOW, load, tmp_path)
    state = doc["sources"]["cash"]
    assert state["failed"] and state["success"].startswith("2026-12-15")
    assert doc["data"]["cash"] == old
    assert not updater.due(state, NOW + timedelta(minutes=30))
    assert updater.due(state, NOW + timedelta(hours=1))


def test_publish_and_retry_intervals(tmp_path):
    doc = {"sources": {}, "data": {}}
    assert updater.refresh(doc, "hazards", NOW, lambda *_: [], tmp_path)
    status = doc["sources"]["hazards"]
    assert not updater.due(status, NOW + timedelta(hours=5))
    assert updater.due(status, NOW + timedelta(hours=6))
    assert not updater.due(
        dict(status, hours=720, failed=True), NOW + timedelta(hours=20)
    )
    files = [tmp_path / "a.json", tmp_path / "dist" / "a.json"]
    updater.publish(doc, files)
    assert all(json.loads(f.read_bytes()) == doc for f in files)
    assert not list(tmp_path.rglob("*.tmp"))


def test_quality_filter_excludes_fill_cloud_and_unusable_windows():
    def data(flags):
        return {
            "subset": [
                {"calendar_date": "2026-11-01", "band": band, "data": rows}
                for band, rows in [
                    ("16_days_NDVI", [2000, 4000, 5000, -3000]),
                    ("16_days_pixel_reliability", flags),
                ]
            ]
        }

    assert feeds.ndvi_samples(data([0, 0, 3, 0])) == {"2026-11-01": [0.3, 2]}
    assert feeds.ndvi_samples(data([1, 2, 3, 0])) == {}


def test_hazard_overlap_excludes_holes_and_unmapped_land():
    mask = Image.new("P", (4320, 2160))
    mask.putpixel((2160, 1080), 1)
    shape = [[(-2, -2), (2, -2), (2, 2), (-2, 2), (-2, -2)]]
    assert feeds.hazard_cells([shape], {"sugar": mask}) == {"sugar": 1}
    hole = [(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]
    assert feeds.hazard_cells([[*shape, hole]], {"sugar": mask}) == {}


def test_partial_refresh_cannot_drop_or_backdate_one_pipeline(tmp_path):
    a = {"key": "a", "series": [["2026-12-14", 0]]}
    b = {"key": "b", "series": [["2026-12-15", 5]]}
    doc = {"data": {"pipes": [a, b]}, "sources": {}}
    assert not updater.refresh(doc, "pipes", NOW, lambda *_: [b], tmp_path)
    assert doc["data"]["pipes"] == [a, b]
    assert updater.refresh(doc, "pipes", NOW, lambda *_: [a, b], tmp_path)


def test_saved_bundle_records_trade_coverage_and_real_dates():
    doc = json.loads(updater.PUBLIC.read_bytes())
    assert doc["version"] == 1 and set(updater.EVERY) == set(doc["sources"])
    assert doc["data"]["trade"]["lithium"]["reporters"] > 0
    for key in doc["data"]:
        assert doc["sources"][key]["success"]
        assert isinstance(updater.last_observation(key, doc["data"][key]), str)
