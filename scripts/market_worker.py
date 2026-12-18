"""Run the existing source schedules on the Fly volume, outside the web workers."""

import json
import os
import shutil
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import market_refresh as refresh

SCHEDULE = refresh.EVERY | refresh.desk.INTERVALS
MIN_FREE = 256 * 1024**2


def seed(root):
    # A restart or new image must not replace fresher data on the volume.
    for name in ("feed.json", "desk.json"):
        path = root / name
        if not path.exists():
            refresh.publish(json.loads((refresh.SEED / name).read_bytes()), [path])


def prune(cache):
    # Keep retrieval vintages and reusable inputs bounded. Scratch directories
    # can be left behind by a timed-out source or a previous deploy.
    if not cache.exists():
        return
    cutoff = time.time() - 30 * 86400
    for path in cache.iterdir():
        if path.is_dir() and path.name.startswith("tmp"):
            shutil.rmtree(path)
        elif path.is_file() and path.stat().st_mtime < cutoff:
            path.unlink()
    for path in (cache / "vintages").glob("*/*.json.gz"):
        if path.stat().st_mtime < cutoff:
            path.unlink()


def run_due(root):
    heartbeat = root / "scheduler"
    # Run the most frequently updated sources before large monthly downloads.
    states = {}
    for filename in ("feed.json", "desk.json"):
        states.update(json.loads((root / filename).read_bytes())["sources"])
    for name in sorted(SCHEDULE, key=SCHEDULE.get):
        heartbeat.touch()
        status = states.get(name, {})
        now = datetime.now(UTC)
        if status.get("hours") == SCHEDULE[name] and not refresh.due(status, now):
            continue
        if shutil.disk_usage(root).free < MIN_FREE:
            raise RuntimeError("Insufficient free space for Markets refresh")
        # Each publisher gets a fresh process, a deadline and its own failure
        # state. A slow provider cannot hold the stream or the API open.
        try:
            subprocess.run(
                [sys.executable, "-u", "scripts/market_refresh.py", "--only", name],
                check=True,
                timeout=1200 if SCHEDULE[name] >= 168 else 600,
            )
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            print("Markets refresh failed:", name, exc, flush=True)
            # Normal parser failures already record the unsuccessful check.
            # Record process exits and timeouts as well, preserving old values.
            bundle = root / ("desk.json" if name in refresh.desk.INTERVALS else "feed.json")
            latest = json.loads(bundle.read_bytes())
            state = latest["sources"].setdefault(name, {})
            if state.get("checked") == status.get("checked"):
                state.update(checked=now.isoformat(), hours=SCHEDULE[name], failed=True)
                refresh.publish(latest, [bundle])
    heartbeat.touch()


def main():
    root = Path(os.environ["MARKETS_DIR"])
    seed(root)
    while True:
        prune(root / "cache")
        run_due(root)
        time.sleep(900)


if __name__ == "__main__":
    main()
