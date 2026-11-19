"""Acceptance regressions: natural lists share the user's goal intent."""

import json

import pytest

from app.contracts import DATA_DIR
from app.services.wellness import goal_intended


@pytest.mark.parametrize(
    "text, goals",
    [
        ("我想关注睡眠、精力和免疫力，首要目标是睡眠。", ["sleep", "energy", "immune"]),
        ("想改善睡眠，其次精力。", ["sleep", "energy"]),
    ],
)
def test_explicit_goal_lists_keep_every_named_goal(text, goals):
    schema = json.loads((DATA_DIR / "wellness.json").read_text("utf-8"))
    assert all(goal_intended(schema, text, goal) for goal in goals)


@pytest.mark.parametrize("text", [
    "我想改善睡眠，最近肠胃也不太好", "我想关注睡眠，不是肠胃",
    "我想关注睡眠，我朋友担心肠胃", "我想改善睡眠，我经常加班，肠胃",
])
def test_list_carry_does_not_turn_symptoms_or_negation_into_goals(text):
    schema = json.loads((DATA_DIR / "wellness.json").read_text("utf-8"))
    assert not goal_intended(schema, text, "gut")
