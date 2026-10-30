"""Repeatable localhost HTTP/process faults. Uses an injected SDK transport, never real AI."""

import json
import os
import socket
import sqlite3
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from uuid import uuid4

import httpx

from qa.fault_server import ARTIFACTS, CONTROL


def main():
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    process = None
    logs = (ARTIFACTS / "fault-http-server.log").open("w", encoding="utf-8")
    rows = []

    def configure(**state):
        CONTROL.write_text(json.dumps(state), encoding="utf-8")

    def start():
        nonlocal process
        process = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "qa.fault_server:create_fault_app",
                "--factory",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
            ],
            cwd=Path(__file__).resolve().parents[1],
            env={**os.environ, "QA_TIMEOUT_SECONDS": "1"},
            stdout=logs,
            stderr=logs,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        for _ in range(80):
            if process.poll() is not None:
                raise RuntimeError("Fault server failed; see local log")
            try:
                if httpx.get(base + "/health", timeout=1).status_code == 200:
                    return
            except httpx.HTTPError:
                pass
            time.sleep(0.1)
        raise RuntimeError("Fault server startup timed out")

    def stop():
        if process and process.poll() is None:
            process.kill()
            process.wait(timeout=5)

    def new():
        return client.post("/api/sessions").json()["assessment"]["session_id"]

    def get(sid):
        return client.get(f"/api/sessions/{sid}").json()

    def extract(sid, body=None):
        return client.post(
            f"/api/sessions/{sid}/extract-profile",
            json=body or {"request_id": str(uuid4()), "base_profile_version": 0, "text": "我26岁"},
        )

    def record(name, **details):
        rows.append({"case": name, "passed": True, **details})
        print(f"PASS {name}", flush=True)
        (ARTIFACTS / "fault-http-report.json").write_text(
            json.dumps(
                {"kind": "injected_sdk_and_real_http_process_faults", "rows": rows}, indent=2
            ),
            encoding="utf-8",
        )

    configure(mode="success")
    try:
        start()
        # Process kills and unhandled 500s close server sockets. Use fresh connections so
        # recovery assertions inspect persisted state, not platform-specific stale-pool races.
        with httpx.Client(
            base_url=base, timeout=30, limits=httpx.Limits(max_keepalive_connections=0)
        ) as client:
            for mode, expected in [
                ("timeout", "PROVIDER_TIMEOUT"),
                ("connection", "PROVIDER_CONNECTION_ERROR"),
                ("auth", "PROVIDER_AUTH_ERROR"),
                ("rate_limit", "PROVIDER_RATE_LIMITED"),
                ("upstream_500", "PROVIDER_HTTP_ERROR"),
                ("refusal", "PROVIDER_REFUSAL"),
                ("invalid", "INVALID_OUTPUT"),
            ]:
                configure(mode=mode, delay_seconds=1.2)
                sid = new()
                before = get(sid)["assessment"]["profile"]
                result = extract(sid)
                assert result.status_code == 200, (mode, result.status_code)
                body = result.json()
                assert body["reason_code"] == expected, (mode, body["reason_code"])
                after = get(sid)
                assert after["assessment"]["profile"] == before
                assert (
                    after["input_review"]["status"] == "fallback"
                    and after["pending_proposal"] is None
                )
                audit = client.get(f"/api/sessions/{sid}/audit").json()
                assert len(audit["llm_calls"]) == 1 and not audit["evidence"]
                assert "SYNTHETIC_PRIVATE_BODY" not in json.dumps(audit)
                record(mode, reason=expected, session_id=sid)

            configure(mode="success", drop_after_commit="/profile/confirm")
            sid = new()
            proposal = extract(sid).json()["session"]["pending_proposal"]
            body = {
                "request_id": str(uuid4()),
                "base_profile_version": 0,
                "proposal_id": proposal["id"],
            }
            path = f"/api/sessions/{sid}/profile/confirm"
            assert client.post(path, json=body).status_code == 502
            assert get(sid)["assessment"]["profile"]["version"] == 1
            assert client.post(path, json=body).status_code == 200
            audit = client.get(f"/api/sessions/{sid}/audit").json()
            assert len(audit["changes"]) == 1
            assert get(sid)["assessment"]["profile"]["version"] == 1
            record("committed_response_lost_same_request_retry", session_id=sid, profile_version=1)

            configure(mode="hold", delay_seconds=60)
            sid = new()
            body = {"request_id": str(uuid4()), "base_profile_version": 0, "text": "我26岁"}
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(extract, sid, body)
                for _ in range(60):
                    state = get(sid)
                    if state["input_review"]:
                        break
                    time.sleep(0.05)
                assert state["input_review"]["status"] == "processing"
                expires = datetime.fromisoformat(state["input_review"]["expires_at"]).timestamp()
                assert extract(sid, body).status_code == 409
                stop()
                try:
                    future.result(timeout=5)
                except httpx.HTTPError:
                    pass
                configure(mode="success")
                start()
                assert get(sid)["input_review"]["status"] == "processing"
                # No direct DB edits: let the original reservation expire naturally.
                time.sleep(max(0, expires - time.time() + 0.2))
                recovered = extract(sid, body).json()
                assert recovered["reason_code"] == "PROVIDER_TIMEOUT"
                assert get(sid)["assessment"]["profile"]["version"] == 0
                audit = client.get(f"/api/sessions/{sid}/audit").json()
                assert len(audit["llm_calls"]) == 1
                record("process_kill_restart_reserved_request_recovery", session_id=sid)

            configure(mode="success")
            sid = new()
            body = {"request_id": str(uuid4()), "base_profile_version": 0, "updates": {"age": 26}}
            lock = sqlite3.connect(ARTIFACTS / "fault-browser.sqlite")
            lock.execute("BEGIN IMMEDIATE")
            try:
                failed = client.patch(f"/api/sessions/{sid}/profile", json=body)
                assert failed.status_code == 500
            finally:
                lock.rollback()
                lock.close()
            assert get(sid)["assessment"]["profile"]["version"] == 0
            assert client.patch(f"/api/sessions/{sid}/profile", json=body).status_code == 200
            assert get(sid)["assessment"]["profile"]["version"] == 1
            record("sqlite_write_lock_atomic_failure_and_retry", session_id=sid)

            stop()
            configure(mode="missing_key")
            start()
            sid = new()
            assert extract(sid).json()["reason_code"] == "PROVIDER_NOT_CONFIGURED"
            record("missing_key_explicit_fallback", session_id=sid)
    finally:
        stop()
        logs.close()
        configure(mode="success")
    print(f"{len(rows)} fault cases passed; no real model calls.")


if __name__ == "__main__":
    main()
