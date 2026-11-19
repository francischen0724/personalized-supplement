"""The fixed grouped-intake test set, replayed offline with an ideal extraction."""

import json
import time

import pytest

from app.contracts import load_bundle
from app.repository import SQLiteRepository
from app.service import AssessmentService
from qa.evaluate_intake import CASES, Oracle, run_case

CASE_LIST = json.loads(CASES.read_text("utf-8"))["cases"]


@pytest.mark.parametrize("case", CASE_LIST, ids=[c["id"] for c in CASE_LIST])
def test_server_rules_for_each_fixed_case(case, tmp_path):
    bundle = load_bundle()

    def make_service():
        return AssessmentService(
            SQLiteRepository(tmp_path / f"{time.perf_counter_ns()}.db"), bundle
        )

    result = run_case(case, make_service, Oracle(), None)
    failed = [
        (t["turn"], c["check"], c["got"])
        for t in result["turns"]
        for c in t["checks"]
        if not c["ok"]
    ]
    assert not failed


def test_case_file_has_at_least_twenty_cases():
    assert len(CASE_LIST) >= 20
