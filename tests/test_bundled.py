"""The public response cache must be transparent across updates and callers."""
import gzip
import json
import os
import sqlite3
from datetime import date

from app import bundled, create_app, db, drivers, loader, stories
from app.models import Site


def test_large_gallery_encodings_and_live_health_are_independent(app, client):
    path = "/api/landchange"
    first = client.get(path, headers={"Accept-Encoding": "gzip"})
    second = client.get(path, headers={"Accept-Encoding": "gzip"})
    plain = client.get(path, headers={"Accept-Encoding": "gzip;q=0"})
    assert first.headers["Content-Encoding"] == second.headers["Content-Encoding"] == "gzip"
    assert "Accept-Encoding" in second.vary and "Accept-Encoding" in plain.vary
    assert "Content-Encoding" not in plain.headers
    assert first.data == second.data and gzip.decompress(second.data) == plain.data
    entries = app.extensions["bundled_responses"].entries
    assert len(entries) == 2
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/sites?offset=invalid").status_code == 400
    assert len(entries) == 2


def test_identical_data_fresh_request_headers_and_bounded_cache(app, client, seeded_site, monkeypatch):
    monkeypatch.setattr(bundled, "MAX_ENTRIES", 2)
    first = client.get("/api/sites", headers={"X-Request-ID": "first", "Origin": "http://localhost:5173"})
    assert first.headers["Access-Control-Allow-Origin"] == "http://localhost:5173"

    with monkeypatch.context() as patch:
        def unexpected_render(*a, **kw):
            raise AssertionError("The cached response was rendered twice")

        patch.setattr(Site, "to_dict", unexpected_render)
        hit = client.get("/api/sites", headers={"X-Request-ID": "second", "Origin": "http://localhost:8880"})
        assert hit.data == first.data
        assert hit.headers["X-Request-ID"] == "second"
        assert hit.headers["Access-Control-Allow-Origin"] == "http://localhost:8880"

    assert client.get("/api/sites?offset=1").get_json()["sites"] == []
    assert client.get("/api/sites?offset=2").get_json()["offset"] == 2
    entries = app.extensions["bundled_responses"].entries
    assert len(entries) == 2
    assert all(key[1] for key in entries)


def test_database_writes_rollbacks_and_misses(client, seeded_site):
    path = f"/api/sites/{seeded_site.id}"
    assert client.get(path).get_json()["name"] == "Test Basin"
    seeded_site.name = "Changed"
    db.session.commit()
    assert client.get(path).get_json()["name"] == "Changed"
    seeded_site.name = "Uncommitted"
    db.session.flush()
    assert client.get(path).get_json()["name"] == "Uncommitted"
    db.session.rollback()
    assert client.get(path).get_json()["name"] == "Changed"
    db.session.delete(seeded_site)
    db.session.commit()
    assert client.get(path).status_code == 404


def test_loader_connection_invalidates_cached_read_in_wal_mode(_env, tmp_path, monkeypatch):
    path = tmp_path / "sites.sqlite"
    monkeypatch.setenv("SQLALCHEMY_DATABASE_URI", "sqlite:///" + path.as_posix())
    app = create_app()
    with app.app_context():
        db.create_all()
        loader.load(force=True)
        db.session.remove()
        engine = db.engine
    client = app.test_client()
    with sqlite3.connect(path) as writer:
        writer.execute("PRAGMA journal_mode=WAL")
        assert client.get("/api/sites/1").get_json()["name"] != "Reloaded"
        writer.execute("UPDATE sites SET name = 'Reloaded' WHERE id = 1")
        writer.commit()
        assert client.get("/api/sites/1").get_json()["name"] == "Reloaded"
    writer.close()
    engine.dispose()


def test_replaced_story_files_reload_even_with_preserved_mtime(client, monkeypatch, tmp_path):
    source = json.loads(stories.STORIES_PATH.read_text(encoding="utf-8"))
    row = next(s for s in source["stories"] if s["slug"] == "jamuna")
    source_path = tmp_path / "stories.json"
    monkeypatch.setattr(stories, "STORIES_PATH", source_path)
    for title in ("First", "Other"):
        row["title"] = title
        replacement = tmp_path / "replacement.json"
        replacement.write_text(json.dumps(source), encoding="utf-8")
        os.utime(replacement, (1700000000, 1700000000))
        replacement.replace(source_path)
        assert client.get("/api/stories/jamuna").get_json()["title"] == title


def test_snapshot_removal_and_daily_citation(client, monkeypatch, tmp_path):
    loader.load(force=True)
    path = tmp_path / "drivers.json"
    path.write_bytes(drivers.SNAPSHOT_PATH.read_bytes())
    monkeypatch.setattr(drivers, "SNAPSHOT_PATH", path)
    url = "/api/findings/okavango-flood-pulse"
    assert client.get(url).get_json()["compare_with"]
    path.unlink()
    assert not client.get(url).get_json()["compare_with"]

    class Tomorrow(date):
        @classmethod
        def today(cls):
            return cls(2028, 1, 1)

    monkeypatch.setattr(stories, "date", Tomorrow)
    monkeypatch.setattr(bundled, "date", Tomorrow)
    assert "Accessed 2028-01-01" in client.get(url).get_json()["citation"]
