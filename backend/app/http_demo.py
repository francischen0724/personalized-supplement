"""Run an adaptive demo over real HTTP, optionally starting a temporary local server."""

import argparse
import json
import os
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request, build_opener
from uuid import uuid4

from app.contracts import load_bundle

BACKEND = Path(__file__).resolve().parents[1]


class Client:
    def __init__(self, base_url):
        self.base_url = base_url.rstrip("/")
        self.opener = build_opener(ProxyHandler({}))

    def request(self, method, path, payload=None, expected=200):
        data = json.dumps(payload).encode() if payload is not None else None
        request = Request(
            self.base_url + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        try:
            response = self.opener.open(request, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            body = json.loads(response.read())
            if response.status != expected:
                raise AssertionError(f"{method} {path}: HTTP {response.status}: {body}")
            return body


@contextmanager
def local_server(database, *, database_url=None):
    database = database.resolve()
    database.parent.mkdir(parents=True, exist_ok=True)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    log_path = database.parent / f"http-demo-server-{uuid4().hex[:8]}.log"
    environment = {**os.environ, "SUPPLEMENT_DB_PATH": str(database), "LLM_PROVIDER": "mock"}
    environment.pop("SUPPLEMENT_DATABASE_URL", None)
    if database_url is not None:
        environment["SUPPLEMENT_DATABASE_URL"] = database_url
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:create_app",
                "--factory",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
            ],
            cwd=BACKEND,
            env=environment,
            stdout=log,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
        )
        try:
            client, deadline = Client(url), time.monotonic() + 15
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError(f"Server exited. See {log_path}")
                try:
                    client.request("GET", "/health")
                    break
                except (URLError, TimeoutError):
                    time.sleep(0.1)
            else:
                raise RuntimeError(f"Server startup timed out. See {log_path}")
            yield url
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)


def run_demo(base_url):
    client = Client(base_url)
    assert client.request("GET", "/health")["llm_enabled"] is False
    persona = next(s for s in load_bundle().scenarios.scenarios if s.id == "P07")
    answers = persona.checkpoints[0].profile.fields
    view = client.request("POST", "/api/sessions", {}, expected=201)
    session_id = view["assessment"]["session_id"]
    path = f"/api/sessions/{session_id}"

    def command(**extra):
        return {
            "request_id": str(uuid4()),
            "base_profile_version": view["assessment"]["profile"]["version"],
            **extra,
        }

    blocked = client.request("POST", path + "/recommendations", command(), expected=409)
    assert blocked["detail"]["code"] == "ASSESSMENT_NOT_READY"
    questions = []
    for _ in range(25):
        if view["assessment"]["status"] != "COLLECTING":
            break
        question = view["active_question"]
        questions.append(question["feature_id"])
        view = client.request(
            "POST",
            path + "/answers",
            command(
                question_instance_id=question["instance_id"],
                question_id=question["question_id"],
                action="answer",
                value=answers[question["feature_id"]].value,
            ),
        )
    assert view["assessment"]["status"] == "READY_FOR_DEMO"
    initial_profile = view["assessment"]["profile"]
    generation_request = command()
    first = client.request("POST", path + "/recommendations", generation_request)["run"]
    repeated = client.request("POST", path + "/recommendations", generation_request)["run"]
    assert first == repeated
    assert first["selected_product_ids"] == [
        "mock_fiber",
        "mock_multi_standard",
        "mock_omega3_fish",
    ]
    result = client.request(
        "POST",
        path + "/optimize",
        command(constraints={"monthly_budget_cents": 20000}),
    )
    view, budget_run = result["session"], result["run"]
    assert view["assessment"]["profile"] == initial_profile
    assert budget_run["selected_product_ids"] == ["mock_fiber", "mock_omega3_fish"]
    view = client.request(
        "PATCH", path + "/profile", command(updates={"diet_type": "vegan"}, kind="life_change")
    )
    assert view["current_run_id"] is None
    final = client.request("POST", path + "/recommendations", command())["run"]
    assert final["selected_product_ids"] == ["mock_b12", "mock_fiber"]
    history = client.request("GET", path + "/runs")
    assert len(history) == 3 and sum(run["is_current"] for run in history) == 1
    assert all("PROFILE_CHANGED" in run["stale_reasons"] for run in history[:2])
    audit = client.request("GET", path + "/audit")
    assert len(audit["evidence"]) == len(questions) + 1
    return {
        "passed": True,
        "transport": "real_http",
        "llm_enabled": False,
        "session_id": session_id,
        "asked_fields": questions,
        "question_count": len(questions),
        "profile_versions": [initial_profile["version"], final["profile_snapshot"]["version"]],
        "runs": [
            {
                "step": label,
                "id": run["id"],
                "selected_product_ids": run["selected_product_ids"],
                "monthly_cost_cents": run["total_monthly_cost_cents"],
            }
            for label, run in (("initial", first), ("budget_200", budget_run), ("vegan", final))
        ],
        "event_count": len(audit["events"]),
    }


def run_language_demo(base_url):
    client, bundle = Client(base_url), load_bundle()
    assert client.request("GET", "/health")["language_provider"] == "mock"
    view = client.request("POST", "/api/sessions", {}, expected=201)
    session_id = view["assessment"]["session_id"]
    path = f"/api/sessions/{session_id}"

    def post(suffix, expected=200, **extra):
        current = client.request("GET", path)
        return client.request(
            "POST",
            path + suffix,
            {
                "request_id": str(uuid4()),
                "base_profile_version": current["assessment"]["profile"]["version"],
                **extra,
            },
            expected=expected,
        )

    first = post("/extract-profile", text=bundle.mocks.fixtures[0].text)
    assert first["accepted"] and first["session"]["assessment"]["profile"]["version"] == 0
    post("/recommendations", expected=409)
    view = post(
        "/profile/confirm", proposal_id=first["session"]["pending_proposal"]["id"], kind="initial"
    )
    answers = bundle.scenarios.scenarios[0].checkpoints[0].profile.fields
    asked = []
    for _ in range(20):
        if view["assessment"]["status"] != "COLLECTING":
            break
        question = view["active_question"]
        asked.append(question["feature_id"])
        view = post(
            "/answers",
            question_instance_id=question["instance_id"],
            question_id=question["question_id"],
            action="answer",
            value=answers[question["feature_id"]].value,
        )
    initial = post("/recommendations")["run"]
    assert initial["selected_product_ids"] == ["mock_omega3_fish"]
    second = post("/extract-profile", text=bundle.mocks.fixtures[5].text)
    pending = second["session"]["pending_proposal"]
    rejected = post("/profile/confirm", expected=409, proposal_id=pending["id"])
    assert rejected["detail"]["code"] == "CONFLICT_RESOLUTION_REQUIRED"
    post(
        "/profile/confirm",
        proposal_id=pending["id"],
        resolutions={"fish_frequency": "use_proposed"},
        kind="life_change",
    )
    final = post("/recommendations")["run"]
    assert final["selected_product_ids"] == []
    fallback = post("/extract-profile", text="今天天气怎么样？")
    assert fallback["reason_code"] == "MOCK_UNMATCHED"
    post("/recommendations", expected=409)
    restored = post("/extract-profile/discard", call_id=fallback["call"]["call_id"])
    assert restored["input_review"] is None
    assert restored["assessment"]["profile"] == final["profile_snapshot"]
    audit = client.request("GET", path + "/audit")
    return {
        "passed": True,
        "transport": "real_http",
        "provider": "mock",
        "session_id": session_id,
        "question_count": len(asked),
        "asked_fields": asked,
        "initial_products": initial["selected_product_ids"],
        "after_correction_products": final["selected_product_ids"],
        "conflict_requires_explicit_resolution": True,
        "fallback_blocks_generation": True,
        "llm_calls": audit["llm_calls"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", help="Use an already running local server")
    parser.add_argument(
        "--language", action="store_true", help="Include Mock language and confirmation"
    )
    parser.add_argument("--db", type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    label = "http-language-demo" if args.language else "http-demo"
    database = args.db or BACKEND / "artifacts" / f"{label}.sqlite"
    report_path = args.report or BACKEND / "artifacts" / f"{label}-report.json"
    demo = run_language_demo if args.language else run_demo
    if args.base_url:
        report = demo(args.base_url)
    else:
        with local_server(database) as url:
            report = demo(url)
        report["database"] = str(database.resolve())
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"PASS {label}: {report['question_count']} structured answers, persisted audit history")
    print(f"Report: {report_path.resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
