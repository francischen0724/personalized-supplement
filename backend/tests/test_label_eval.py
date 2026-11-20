"""The label eval scores honestly: offline, with the known facts of each synthetic label."""

import json
from pathlib import Path

import pytest

pytest.importorskip("PIL")

from app.language.label_scan import LabelIngredient, clean  # noqa: E402
from qa.evaluate_labels import CASES, score, truth  # noqa: E402
from qa.label_images import render  # noqa: E402

CASE_LIST = json.loads(Path(CASES).read_text("utf-8"))["cases"]


@pytest.mark.parametrize("case", CASE_LIST, ids=[c["id"] for c in CASE_LIST])
def test_each_label_renders_and_its_own_facts_score_full_marks(case):
    assert render(case)[:8] == b"\x89PNG\r\n\x1a\n"
    checks, counts = score(case, clean(truth(case)))
    assert all(ok for _, ok in checks), [c for c, ok in checks if not ok]
    assert counts == {"guessed": 0, "cautious_on_clear": 0, "missed": 0, "extra": 0}


def test_a_number_guessed_under_glare_is_counted():
    case = next(c for c in CASE_LIST if c["id"] == "l08_zinc_glare")
    facts = clean(truth(case))
    guessed = facts.model_copy(
        update={
            "ingredients": [
                LabelIngredient(
                    name="锌", amount="15", unit="mg", daily_value_percent=None, confidence="clear"
                ),
                *facts.ingredients[1:],
            ]
        }
    )
    _, counts = score(case, guessed)
    assert counts["guessed"] == 1
