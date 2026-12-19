"""Read the atomic Markets snapshots. Never contact a publisher on these requests."""
from __future__ import annotations

import gzip
import json
import os
import time
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from flask import Response, abort, jsonify, request

from app.bundled import file_version


def directory():
    root = os.getenv("MARKETS_DIR")
    if not root:
        abort(404)
    return Path(root)


def snapshot(name, *, stream=False):
    if stream:
        if name not in ("board", "history") or os.getenv("MARKETS_STREAM") != "1":
            abort(404)
        root = directory() / "pilot"
    else:
        if name not in ("feed", "desk", "universe"):
            abort(404)
        root = directory()
    return root / (name + ".json")


@lru_cache(maxsize=8)
def _body(version, compress):
    body = version[0].read_bytes()
    if compress:
        return gzip.compress(body, compresslevel=3, mtime=0)
    return body


def serve(path):
    version = file_version(path)
    if version[1] is None or (path.stem == "board" and time.time_ns() - version[3] > 15_000_000_000):
        return jsonify(error="Market data unavailable"), 503, {"Cache-Control": "no-store"}
    compress = request.accept_encodings["gzip"] > 0
    response = Response(_body(version, compress), mimetype="application/json")
    response.vary.add("Accept-Encoding")
    if compress:
        response.headers["Content-Encoding"] = "gzip"
    if path.stem == "board":
        response.cache_control.no_store = True
    else:
        # Polling clients can revalidate unchanged bundles without downloading them.
        response.cache_control.no_cache = True
        response.add_etag()
        response.make_conditional(request)
    return response


def status():
    """Report independent source failures separately from a stopped worker."""
    root = directory()
    now = time.time()

    def age(path):
        return max(0, int(now - path.stat().st_mtime)) if path.exists() else None

    sources = {}
    for name in ("feed", "desk", "universe"):
        path = snapshot(name)
        if path.exists():
            sources.update(json.loads(path.read_bytes())["sources"])
    overdue = sorted(
        key for key, value in sources.items()
        if not value.get("success") or
        now - datetime.fromisoformat(value["success"]).timestamp() > (value["hours"] + 1) * 3600
    )
    return jsonify(
        schedulerSeconds=age(root / "scheduler"),
        sourceCount=len(sources),
        failed=sorted(key for key, value in sources.items() if value.get("failed")),
        overdue=overdue,
        retained={k: v["retained"] for k, v in sources.items() if v.get("retained")},
        boardSeconds=age(root / "pilot/board.json") if os.getenv("MARKETS_STREAM") == "1" else None,
        historySeconds=age(root / "pilot/history.json") if os.getenv("MARKETS_STREAM") == "1" else None,
    ), 200, {"Cache-Control": "no-store"}
