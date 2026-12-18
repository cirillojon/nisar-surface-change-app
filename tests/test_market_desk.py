"""Offline checks for public source identities, accounting and update isolation."""

import gzip
import io
import zipfile
import json
import sys
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import market_desk as desk
import market_refresh as updater

sys.path.pop(0)


def test_crush_is_matched_by_session_converted_to_dollars():
    d = "2026-12-10"
    beans = [["2026-12-09", 999], [d, 1200]]
    assert desk.crush(beans, [[d, 300]], [[d, 55]]) == [[d, 0.65, 1200, 300, 55]]
    assert desk.crush(beans, [["2026-12-11", 300]], [[d, 55]]) == []


def test_month_codes_and_delivery_year_roll():
    day = date(2026, 12, 30)
    assert desk.maturities(day, "soybeans")[:2] == [
        ("2027-01", "ZSF27.CBT"),
        ("2027-03", "ZSH27.CBT"),
    ]
    assert desk.maturities(day, "oil")[0] == ("2027-02", "BZG27.NYM")
    for key in desk.CONTRACTS:
        legs = desk.maturities(date(2026, 11, 20), key)
        assert legs == sorted(set(legs)) and len(legs) == 5


def test_filing_window_stops_on_missing_sessions_and_never_backfills_fifth():
    bars = [["2026-12-04", 10], ["2026-12-07", 11]]
    assert desk.reaction(bars, "2026-12-07") == [bars[0], bars[1], None]
    assert desk.reaction(bars, "2026-11-08") is None
    assert desk.reaction(bars, "2026-12-08") is None


def test_desk_series_keep_old_data_on_partial_failure_and_archive_revisions(tmp_path):
    now = datetime(2026, 12, 16, tzinfo=UTC)
    doc = {"data": {}, "sources": {}}
    row = {"BHP": [["2026-12-14", 55]], "RIO": [["2026-12-15", 62]]}

    def refresh(value, minute):
        return updater.refresh(
            doc,
            "securities",
            now + timedelta(minutes=minute),
            lambda *_: value,
            tmp_path,
        )

    assert refresh(row, 0)
    assert not refresh({"BHP": [["2026-12-15", 56]]}, 1)
    assert not refresh({**row, "BHP": [["2026-12-13", 55]]}, 2)
    assert doc["data"]["securities"] == row
    assert refresh(row, 3)
    assert refresh({**row, "RIO": [["2026-12-15", 63]]}, 4)
    versions = sorted((tmp_path / "vintages" / "securities").glob("*.gz"))
    assert len(versions) == 2
    assert json.loads(gzip.decompress(versions[0].read_bytes()))["data"] == row
    assert doc["sources"]["securities"]["through"] == "2026-12-15"
    assert not doc["sources"]["securities"]["failed"]


@pytest.mark.parametrize(
    "url", ["http://invalid.org", "javascript:bad()", "https://user@invalid.org"]
)
def test_headlines_require_public_https_links(url):
    assert (
        desk.news_entry(
            "Copper production this month", "Example", url, "2026-12-17", "Example"
        )
        is None
    )


def test_gdelt_uses_the_sharing_image_and_ignores_unsafe_thumbnails():
    fields = [""] * 27
    fields[0:5] = [
        "edition",
        "20261217174500",
        "1",
        "example.org",
        "https://example.org/copper",
    ]
    fields[-1] = "<PAGE_TITLE>Copper production this month</PAGE_TITLE>"
    fields[18] = "https://cdn.example.org/cover.jpg?w=240&amp;h=160"
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        archive.writestr("news.tsv", "\t".join(fields))
    [story] = desk.gdelt_titles(data.getvalue())
    assert story["image"] == "https://cdn.example.org/cover.jpg?w=240&h=160"
    for invalid in (
        "http://example.org/cover.jpg",
        "https://user@example.org/image",
        "https://[bad",
        "https://localhost/image",
        "https://127.0.0.1/image",
        "data:image/png,abc",
    ):
        assert not desk.cover_url(invalid)


def test_real_bundle_has_observation_dates_valid_units_and_coverage():
    doc = json.loads(updater.PUBLIC.with_name("desk.json").read_bytes())
    data = doc["data"]
    assert set(doc["sources"]) == set(desk.INTERVALS) == set(data)
    for name, d in data.items():
        assert desk.validate(name, d, None) == doc["sources"][name]["through"]
        assert datetime.fromisoformat(doc["sources"][name]["success"]).tzinfo
    assert set(data["filings"]) == set(desk.SYMBOLS)
    for row in data["sales"].values():
        for report in row:
            assert abs(report["total"] - report["open"] - report["cumulative"]) <= 2
    for series in data["inspections"].values():
        assert len(series) > 510
        assert all(0 <= china <= total for _, total, china in series)
    for day, spread, inland, gulf in data["corridor"]["Iowa"]:
        assert abs(gulf - inland - spread) < 0.001
    assert all(r["filed"] >= r["day"] for r in data["holdings"])
    assert all(
        p["mw"] > 0 and -90 < p["lat"] < 90 and -180 < p["lon"] < 180
        for p in data["generation"]["plants"]
    )
    assert all(
        peak >= mean > 0 for series in data["grid"].values() for _, mean, peak in series
    )
    assert all(
        d > data["river"]["memphis"][-1][0] for d, v in data["river"]["forecast"]
    )
    for d in data["strips"].values():
        assert d["curve"] == sorted(d["curve"]) and len(d["curve"]) >= 2
        for day, value, beans, meal, oil in d.get("crush", []):
            assert abs(value - (meal * 0.022 + oil * 0.11 - beans / 100)) < 0.0001


def test_news_sampler_skips_an_announced_future_bucket_and_a_missing_archive(
    monkeypatch, tmp_path
):
    from types import SimpleNamespace

    import requests

    calls = []
    current = datetime.now(UTC).replace(second=0, microsecond=0)
    latest = current.replace(minute=current.minute // 15 * 15)
    announced = latest + timedelta(minutes=15)

    def fake_get(url):
        calls.append(url)
        if url.endswith("lastupdate.txt"):
            return SimpleNamespace(
                text=f"https://data.gdeltproject.org/gdeltv2/{announced:%Y%m%d%H%M%S}.gkg.csv.zip"
            )
        if latest.strftime("%Y%m%d%H%M%S") in url:
            raise requests.HTTPError(response=SimpleNamespace(status_code=404))
        return SimpleNamespace(content=b"ok")

    monkeypatch.setattr(desk, "get", fake_get)
    monkeypatch.setattr(desk, "gdelt_titles", lambda _: ["news"])
    assert desk.gdelt(current.date(), tmp_path) == ["news"]
    assert len(calls) == 3
    assert calls[-1].endswith(
        (latest - timedelta(minutes=15)).strftime("%Y%m%d%H%M%S.gkg.csv.zip")
    )


def test_quota_limited_trade_import_resumes_only_complete_same_year_commodities(
    monkeypatch, tmp_path
):
    ctx = updater.ctx
    monkeypatch.setattr(ctx, "TRADE_YEAR", 2024)
    day = date(2026, 12, 15)

    def stop(done, save):
        assert not done
        save(
            "sugar",
            {
                "year": 2024,
                "hs": "1701",
                "buyers": {str(i): {"buy": [10]} for i in range(6)},
            },
        )
        raise TimeoutError("quota")

    monkeypatch.setattr(ctx, "trade", stop)
    with pytest.raises(TimeoutError):
        updater.trade_batch(day, tmp_path)
    saved = (tmp_path / "trade-progress.json").read_bytes()

    def resume(done, save):
        assert list(done) == ["sugar"]
        assert done["sugar"]["retrieved"] == day.isoformat()

    monkeypatch.setattr(ctx, "trade", resume)
    updater.trade_batch(day + timedelta(days=1), tmp_path)
    assert not (tmp_path / "trade-progress.json").exists()
    for delay, year in [(8, 2024), (1, 2025)]:
        (tmp_path / "trade-progress.json").write_bytes(saved)
        monkeypatch.setattr(ctx, "TRADE_YEAR", year)
        monkeypatch.setattr(ctx, "trade", stop)
        with pytest.raises(TimeoutError):
            updater.trade_batch(day + timedelta(days=delay), tmp_path)
