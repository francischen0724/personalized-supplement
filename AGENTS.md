# Project working instructions

Canonical repository: `D:\Personalized Supplement`.

- Continue work on D: even if the task's original cwd points into OneDrive. Keep the virtual environment and dependency cache in this repository.
- Read `docs/IMPLEMENTATION_PLAN.md` for current stage and `docs/ARCHITECTURE.md` for agreed boundaries. Stages 1–5 are complete for the local V0 demo; see `docs/STAGE5_VALIDATION.md` and `docs/LIMITATIONS.md` for evidence and known semantic differences. Read `docs/LANGUAGE_LAYER.md` before changing providers.
- `backend/app/data/*.json` is the source of truth for demo configuration. Rule dependencies come from the expression tree, not a separately maintained product/question map.
- LLM output is an unconfirmed proposal. Unknown safety information must stay unknown. Only AssessmentController changes assessment status or authorizes generation. Explicit stop/resume must preserve pending proposals.
- Do not replace simulation fixtures with clinical claims, real dosage rules or claims of proven recommendation quality.
- From `backend`, use `.\.venv\Scripts\python.exe -m app.validate`, `.\.venv\Scripts\python.exe -m app.replay --report artifacts/replay-report.json`, `.\.venv\Scripts\python.exe -m pytest --basetemp=artifacts/pytest-tmp`, and `.\.venv\Scripts\ruff.exe check app tests` for current checks. `python -m app.http_demo` performs real HTTP verification and shuts down its temporary server.
- Keep API handlers thin; transactional commands live in `app/service.py`. Every mutation carries request_id and base_profile_version. GET must never advance state or clarification counts. Keep evidence/runs append-only and commit profile, events, evidence and request deduplication together.
- Network extraction runs outside DB transactions. `LanguageService` reserves request IDs, checks returned results against current input/profile, and finalizes atomically. Pending or failed language input must block generation until explicitly resolved/discarded. Conflicting facts require explicit resolutions; keep or reject does not advance profile version when nothing changes.
- Use `python -m app.language_demo --provider mock` and `python -m app.http_demo --language` for offline language checks. Pytest must not use real network calls. Real evaluation is explicit with `--provider openai`; use synthetic data and preserve mismatches in reports. Default remains Mock; never silently change provider on failure.
- Install/sync with `uv sync --locked --cache-dir 'D:\Personalized Supplement\.uv-cache'`. Update the lockfile intentionally when changing dependencies.
- `scripts/validate.ps1` runs the offline delivery suite. `backend/qa/fault_server.py` is an isolated fault harness, never a production provider. Do not run fault harnesses concurrently against their shared control file/database. Real semantic evaluation remains explicit and must use a new report filename.
- Distinguish contract checks, algorithm replay, real LLM evaluation and end-to-end UI verification in progress reports. Do not report later stages as complete based on valid fixture data.
