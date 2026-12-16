"""Per-worker cache for public, read-only responses derived from local data.

Opt in only for routes whose entire input is their URL, declared sources,
and the current date. Health, live lookups and user-specific data stay live.
The view runs inside the rate limiter and before per-request response hooks.
"""
import gzip
from collections import OrderedDict
from datetime import date
from functools import wraps
from pathlib import Path
from threading import Lock

from flask import Response, current_app, request

from app import db

# A full uncompressed coverage grid is ~174 KiB. Keep at most 32 MiB of
# bodies per process, even when many distinct query strings are requested.
MAX_ENTRIES = 128
MAX_BODY_BYTES = 256 * 1024


def file_version(path: Path):
    """Include replacement (rename), not just a rounded modification time."""
    try:
        stat = path.stat()
    except FileNotFoundError:
        return path, None
    return path, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


def _sqlite_version():
    # data_version changes for commits by other connections (loader, WAL,
    # other workers). It is only comparable on the same physical connection.
    # total_changes also covers writes made on this pooled connection.
    session = db.session()
    conn = session.connection()
    identity = conn.info.setdefault("bundled_connection", object())
    raw = conn.connection.driver_connection
    if raw.in_transaction or session.new or session.deleted or session.dirty:
        return None
    return identity, raw.total_changes, raw.execute("PRAGMA data_version").fetchone()[0]


def cached_bundle(*, database=False, sources=lambda: ()):
    def decorate(view):
        @wraps(view)
        def serve(*args, **kwargs):
            if request.method != "GET" or len(request.query_string) > 1024:
                return view(*args, **kwargs)
            revision = None
            if database:
                # A caller's uncommitted work must never populate shared results.
                if db.engine.dialect.name != "sqlite":
                    return view(*args, **kwargs)
                revision = _sqlite_version()
                if revision is None:
                    return view(*args, **kwargs)
            gzip_ok = request.accept_encodings["gzip"] > 0
            key = (
                request.path, request.query_string, date.today(),
                gzip_ok,
                tuple(file_version(path) for path in sources()),
                revision,
            )
            cache = current_app.extensions["bundled_responses"]
            with cache.lock:
                hit = cache.entries.get(key)
                if hit is not None:
                    cache.entries.move_to_end(key)
                    body, headers = hit
                    return Response(body, headers=headers)

            response = view(*args, **kwargs)
            if isinstance(response, Response) and response.status_code == 200:
                body = response.get_data()
                if len(body) >= 4096 and "Content-Encoding" not in response.headers:
                    response.vary.add("Accept-Encoding")
                    if gzip_ok:
                        body = gzip.compress(body, compresslevel=4, mtime=0)
                        response.set_data(body)
                        response.headers["Content-Encoding"] = "gzip"
                if len(body) <= MAX_BODY_BYTES:
                    # Snapshot before Flask adds request IDs, CORS and quota headers.
                    with cache.lock:
                        cache.entries[key] = body, tuple(response.headers)
                        if len(cache.entries) > MAX_ENTRIES:
                            cache.entries.popitem(last=False)
            return response

        return serve
    return decorate


class BundleCache:
    def __init__(self):
        self.entries = OrderedDict()
        self.lock = Lock()
