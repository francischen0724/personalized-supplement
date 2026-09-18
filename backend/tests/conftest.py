import json

import pytest

from app.contracts import DATA_DIR, FILES


@pytest.fixture(autouse=True)
def default_to_offline_provider(monkeypatch):
    # Tests opt in to a transport-injected OpenAI adapter explicitly; never use ambient keys.
    monkeypatch.setenv("LLM_PROVIDER", "mock")


@pytest.fixture
def raw_bundle():
    # A fresh copy per test keeps negative fixtures isolated.
    return {
        key: json.loads((DATA_DIR / filename).read_text(encoding="utf-8"))
        for key, (filename, _) in FILES.items()
    }
