"""Check the production image locally with no credentials or external data calls.

    docker build -t nisar-api:ci .
    python scripts/check_production.py --image nisar-api:ci --report production-results.json

Requires Python 3.11, Docker and Node 22. To run the load client in a separate
container on the API's loopback interface, supply --node-image node:22-bookworm-slim.
"""
import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent / "production"
MOUNT = f"type=bind,source={SCRIPTS},target=/qa,readonly"
OPTIONS = [
    "--rm", "--cpus=1", "--memory=2g", "--mount", MOUNT,
    "-e", "FLASK_ENV=production", "-e", "ALLOWED_ORIGINS=http://127.0.0.1:5173",
    "-e", "RUN_INPROC_WORKER=0", "-e", "WEB_CONCURRENCY=4",
    "-e", "GUNICORN_TIMEOUT=90", "-e", "RATELIMIT_ENABLED=false",
]


def run(*args, timeout=180):
    return subprocess.run(args, check=True, timeout=timeout, stdout=subprocess.PIPE,
                          encoding="utf-8").stdout.strip()


def wait_for_loader(container):
    for _ in range(90):
        try:
            raw = run("docker", "exec", container, "curl", "-sf", "--max-time", "2",
                      "http://127.0.0.1:8880/api/health", timeout=10)
            if json.loads(raw)["site_count"] > 0:
                return
        except subprocess.CalledProcessError:
            pass
        time.sleep(0.5)
    raise RuntimeError("Backend is not healthy with loaded data")


def check_image(args, report):
    network = ["--network", "none"] if args.node_image else ["-p", "127.0.0.1::8880"]
    container = run("docker", "run", "-d", *OPTIONS, *network, args.image)
    try:
        wait_for_loader(container)
        if args.node_image:
            result = run("docker", "run", "--rm", "--network", f"container:{container}", "--mount", MOUNT,
                         args.node_image, "node", "/qa/load.cjs", "8880", str(args.batches))
        else:
            host, port = run("docker", "port", container, "8880/tcp").rsplit(":", 1)
            if host != "127.0.0.1":
                raise RuntimeError("Expected a loopback-only port")
            result = run("node", str(SCRIPTS / "load.cjs"), port, str(args.batches))
        report["load"] = json.loads(result)
        result = run("docker", "exec", container, "python", "/qa/catalog.py", timeout=300)
        report["catalog"] = json.loads(result)
        print("Catalog", result, flush=True)
    except Exception:
        subprocess.run(["docker", "logs", "--tail", "30", container], check=False)
        raise
    finally:
        run("docker", "stop", container)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", required=True)
    parser.add_argument("--node-image")
    parser.add_argument("--batches", type=int, default=4, help="Number of 3,000-request batches (minimum 4)")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    if args.batches < 4:
        parser.error("--batches must be at least 4 to exercise worker recycling")
    report = {"image": run("docker", "image", "inspect", "--format", "{{.Id}}", args.image),
              "node_image": args.node_image, "p95_budget_ms": 1000}
    try:
        check_image(args, report)
        result = run("docker", "run", *OPTIONS, "--network", "none", "--entrypoint", "python",
                     "-e", "PYTHONPATH=/qa:/app", args.image, "/qa/offline.py")
        report["offline"] = json.loads(result)
        print("Offline", result, flush=True)
        slow = [row["name"] for row in report["load"] if row["concurrency"] == 200
                and row["p95_ms"] >= report["p95_budget_ms"]]
        if slow:
            sys.exit(f"Mixed traffic p95 exceeded the budget in {', '.join(slow)}")
    finally:
        if args.report:
            args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
