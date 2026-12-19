"""Check the public Markets API after deployment and on a schedule. No credentials."""
import argparse
import json
import time
from urllib.request import urlopen


def get(base, path):
    with urlopen(base.rstrip("/") + "/api/" + path, timeout=15) as response:
        return json.load(response)


def check(base):
    status = get(base, "markets/status")
    if status["schedulerSeconds"] is None or status["schedulerSeconds"] > 2400:
        raise ValueError("Markets scheduler has stopped")
    for key in ("failed", "overdue"):
        if status[key]:
            print("::warning::Markets", key, ", ".join(status[key]))
    for key, items in status.get("retained", {}).items():
        print("::warning::Markets retained", key, ", ".join(items))
    total = 0
    for bundle in ("feed", "desk", "universe"):
        doc = get(base, "markets/" + bundle + ".json")
        if doc["version"] != 1 or not doc["data"] or not doc["sources"]:
            raise ValueError("Invalid " + bundle)
        total += len(doc["sources"])
    if total != status["sourceCount"] or total < 52:
        raise ValueError("Missing source schedules")
    board = get(base, "pilot/board")
    now = time.time() * 1000
    if not (0 <= now - board["asOf"] < 15000 and 0 <= now - board["verified"] < 360000):
        raise ValueError("Stale stream or contract directory")
    if not any(row.get("mark") and now - row.get("contextAt", 0) < 15000
               for row in board["quotes"].values()):
        raise ValueError("No current asset context")
    if status["historySeconds"] is None or status["historySeconds"] > 7200:
        raise ValueError("Missing or overdue hourly refresh")
    history = get(base, "pilot/history")
    if not any(row.get("bars") and now - row["bars"][-1][0] < 3 * 3600000
               for row in history.values()):
        raise ValueError("No recent completed hourly observations")
    print(total, "sources,", len(board["quotes"]), "tracked contracts, history available")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("--wait", type=int, default=60, help="Seconds to allow for startup/reconnect")
    args = parser.parse_args()
    deadline = time.monotonic() + args.wait
    while True:
        try:
            check(args.base)
            break
        except (OSError, ValueError, KeyError, TypeError) as exc:
            if time.monotonic() >= deadline:
                raise
            print("Rechecking Markets:", exc, flush=True)
            time.sleep(10)
