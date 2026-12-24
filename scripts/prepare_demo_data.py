#!/usr/bin/env python3
"""
Prepare final sample demo data for Mini-SOC defense (Week 13).
Verifies API/DB health, replays realistic 3-site attack traffic, triggers a
2-burst SYN scan within the 10-second correlation window, and prints live stats.
Uses Python standard library only.
"""

import json
import subprocess
import sys
import time
import urllib.error
import urllib.request

HEALTH_URL = "http://localhost:8000/health"
STATS_URL = "http://localhost:8000/api/v1/incidents/stats"
DASHBOARD_URL = "http://localhost:5173"


def fetch_json(url: str, timeout: float = 5.0) -> dict:
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run_step(cmd: list[str], label: str) -> None:
    print(f"[STEP] {label}: {' '.join(cmd)}")
    proc = subprocess.run(cmd, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed with exit code {proc.returncode}: {' '.join(cmd)}")


def main() -> int:
    print("1. Checking Central Ingestion API & PostgreSQL health...")
    try:
        health = fetch_json(HEALTH_URL)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        print(f"[ERROR] Cannot reach {HEALTH_URL}: {exc}")
        return 1

    if health.get("database") != "ok":
        print(f"[ERROR] PostgreSQL status is not ok: {health}")
        return 1
    print(f"   Health OK: status={health.get('status')}, database={health.get('database')}")

    print("\n2. Executing 3-site attack scenario (/root/demo_traffic.sh)...")
    run_step(["docker", "exec", "attacker", "/root/demo_traffic.sh"], "3-site traffic")

    print("\n3. Triggering 2-burst SYN scan on victim-hq (6.2s apart) for correlated OPEN incident...")
    run_step(["docker", "exec", "attacker", "nmap", "-sS", "-p", "1-100", "victim-hq"], "SYN scan burst #1")
    time.sleep(6.2)
    run_step(["docker", "exec", "attacker", "nmap", "-sS", "-p", "1-100", "victim-hq"], "SYN scan burst #2")

    time.sleep(2.0)
    stats = fetch_json(STATS_URL)
    print("\n4. Resulting Incident Stats:")
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    print(f"\n[READY] Open Dashboard in browser: {DASHBOARD_URL}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
