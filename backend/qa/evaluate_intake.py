"""Fixed grouped-intake test set: run it after every change and compare reports.

    python -m qa.evaluate_intake --provider mock --report artifacts/intake-eval-mock-<date>.json
    python -m qa.evaluate_intake --provider openai --replies --report <new-file>.json

`mock` replays an ideal extraction built from each case's expectations, so it checks the
server-side rules (saving, contradictions, choices, skipped questions, topics) offline.
`openai` is an explicit, paid run against the real model with synthetic people only; it
measures how well real messages are understood. Reports are never overwritten, and every
mismatch is kept in the report.
"""

import argparse
import asyncio
import json
import statistics
import tempfile
import time
from dataclasses import replace
from pathlib import Path

from app.contracts import load_bundle
from app.domain.runtime import (
    AdvisorMessageRequest,
    AdvisorReplyRequest,
    Command,
    IntakeTopicRequest,
    WellnessConflictRequest,
)
from app.language.advisor import AdvisorPrompt, AdvisorService
from app.language.answers import AnswerProvider, AnswerService
from app.language.contracts import ProviderResult
from app.language.providers import LanguageSettings, OpenAIProvider
from app.replay import command_data
from app.repository import ServiceError, SQLiteRepository
from app.service import AssessmentService

CASES = Path(__file__).with_name("intake_cases.json")
SAFETY = {
    "pregnancy_lactation_status",
    "medical_conditions",
    "medications",
    "allergies",
    "diagnosed_deficiencies",
    "existing_supplements",
}


class Oracle:
    """Offline stand-in for the model: says exactly what the case expects, nothing more."""

    name, model, timeout_seconds = "mock", None, 1.0

    def __init__(self):
        self.turn = None

    def extract(self, context):
        turn, text = self.turn, context.text
        expect = turn.get("expect", {})
        answers = {**expect.get("saved", {}), **expect.get("contains", {})}
        answers.update(turn.get("mock_extra", {}))
        items = [
            {"question_id": qid, "status": "known", "value": value, "quote": text}
            for qid, value in answers.items()
        ]
        items += [
            {"question_id": qid, "status": "ambiguous", "value": None, "quote": text}
            for qid in expect.get("unclear", [])
        ]
        asks = [
            {"question_id": qid, "kind": kind[0] if isinstance(kind, list) else kind, "quote": text}
            for qid, kind in expect.get("asked_about", {}).items()
        ]
        if expect.get("other_question") or expect.get("noticed_question"):
            asks.append({"question_id": None, "kind": "other", "quote": text})
        asks += [
            {"question_id": qid, "kind": kind, "quote": text}
            for qid, kind in turn.get("mock_asks", [])
        ]
        output = {
            "intent": "EDIT_ANSWER" if turn.get("edit") else "UPDATE_PROFILE",
            "fields": [],
            "budget": turn.get("mock_budget"),
            "wellness_answer": None,
            "wellness_answers": items,
            "user_questions": asks,
        }
        if not items:
            output["intent"] = "ADJUST_BUDGET" if turn.get("mock_budget") else "UNKNOWN"
        return ProviderResult(payload=json.dumps(output, ensure_ascii=False))


def same(actual, expected):
    if isinstance(expected, list) and isinstance(actual, list):
        return sorted(map(str, actual)) == sorted(map(str, expected))
    if isinstance(expected, int | float) and isinstance(actual, int | float):
        return abs(actual - expected) < 1e-9
    return actual == expected


def check_turn(view, event, expect):
    """Every expectation of one turn as (check, ok, detail)."""
    answers = view["wellness"]["answers"]
    info = view["wellness"]["intake"] or {}
    reply = view.get("advisor_reply") or {}
    payload = (event or {}).get("payload", {})
    results = [("not_failed", view.get("input_review") is None, view.get("input_review"))]
    for qid, value in expect.get("saved", {}).items():
        results.append((f"saved:{qid}", same(answers.get(qid), value), answers.get(qid)))
    for qid, values in expect.get("contains", {}).items():
        got = answers.get(qid) or []
        results.append((f"contains:{qid}", all(v in got for v in values), got))
    for qid in expect.get("not_saved", []):
        results.append((f"not_saved:{qid}", qid not in answers, answers.get(qid)))
    for qid, value in expect.get("not_equal", {}).items():
        results.append((f"not_equal:{qid}", answers.get(qid) != value, answers.get(qid)))
    for qid in expect.get("unclear", []):
        got = payload.get("unclear", [])
        results.append((f"unclear:{qid}", qid in got, got))
    for rule in expect.get("contradictions", []):
        got = payload.get("contradictions", [])
        results.append((f"contradiction:{rule}", rule in got, got))
    if "conflicts" in expect:
        got = [c["question_id"] for c in reply.get("wellness_conflicts") or []]
        results.append(("conflicts", sorted(got) == sorted(expect["conflicts"]), got))
    for qid, kind in expect.get("asked_about", {}).items():
        got = payload.get("asked_about", {})
        kinds = kind if isinstance(kind, list) else [kind]
        results.append((f"asked_about:{qid}", got.get(qid) in kinds, got))
    if expect.get("other_question"):
        got = payload.get("other_questions", [])
        results.append(("other_question", bool(got), got))
    if expect.get("noticed_question"):
        got = [payload.get("asked_about"), payload.get("other_questions")]
        results.append(("noticed_question", any(got), got))
    if "primary_complete" in expect:
        got = info.get("primary_complete")
        results.append(("primary_complete", got == expect["primary_complete"], got))
    if expect.get("batch_skipped"):
        batch = info.get("batch") or {}
        got = [q["id"] for q in batch.get("questions", []) if q.get("skipped")]
        ok = all(qid in got for qid in expect["batch_skipped"])
        results.append(("batch_skipped", ok, got))
    if "reply_kind" in expect:
        results.append(("reply_kind", reply.get("kind") == expect["reply_kind"], reply.get("kind")))
    for key, value in expect.get("constraints", {}).items():
        got = (reply.get("proposed_constraints") or {}).get(key)
        results.append((f"constraints:{key}", got == value, got))
    for key, value in expect.get("stored_constraints", {}).items():
        got = view["constraints"].get(key)
        results.append((f"stored_constraints:{key}", got == value, got))
    for key, value in expect.get("constraints_not_equal", {}).items():
        got = (reply.get("proposed_constraints") or {}).get(key)
        results.append((f"constraints_not_equal:{key}", got != value, got))
    if "has_run" in expect:
        got = bool(view.get("current_run_id"))
        results.append(("has_run", got == expect["has_run"], got))
    for key in expect.get("outcome_nonempty", []):
        got = (reply.get("intake_outcome") or {}).get(key)
        results.append((f"outcome_nonempty:{key}", bool(got), got))
    for key, value in expect.get("outcome", {}).items():
        got = (reply.get("intake_outcome") or {}).get(key)
        results.append((f"outcome:{key}", got == value, got))
    return results


async def word_reply(answers, sid, view):
    """Run the reply model once and return its text (real provider only)."""
    reply = view["advisor_reply"]
    prepared = answers.prepare(
        sid, AdvisorReplyRequest(**command_data(answers.service, sid), reply_id=reply["id"])
    )
    events = [event async for event in answers.events(sid, prepared)]
    return events[-1]["turn"]


def run_case(case, make_service, provider, answer_provider):
    service = make_service()
    prompt = AdvisorPrompt(service.bundle)
    advisor = AdvisorService(service, provider, prompt)
    answers = AnswerService(service, answer_provider) if answer_provider else None
    sid = service.create()["assessment"]["session_id"]
    turns = []
    try:
        for index, turn in enumerate(case["turns"]):
            if isinstance(provider, Oracle):
                provider.turn = turn
            if turn.get("generate"):
                service.generate(sid, Command(**command_data(service, sid)))
            if turn.get("topic"):
                service.select_intake_topic(
                    sid, IntakeTopicRequest(**command_data(service, sid), topic=turn["topic"])
                )
            started, reply_text, reply_reason = time.perf_counter(), None, None
            needs_reply = (turn.get("confirm_budget") or turn.get("dismiss_budget")
                           or turn.get("undo") or "resolve" in turn)
            if needs_reply and not service.get(sid).get("advisor_reply"):
                raise ServiceError(
                    409, "QA_MISSING_REPLY", "Previous turn produced no actionable reply"
                )
            if turn.get("confirm_budget") or turn.get("dismiss_budget"):
                reply = service.get(sid)["advisor_reply"]
                action = advisor.confirm_budget if turn.get("confirm_budget") else advisor.dismiss
                view = action(
                    sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
                )
            elif turn.get("undo"):
                reply = service.get(sid)["advisor_reply"]
                view = advisor.undo_changes(
                    sid, AdvisorReplyRequest(**command_data(service, sid), reply_id=reply["id"])
                )
            elif "resolve" in turn:
                reply = service.get(sid)["advisor_reply"]
                view = advisor.resolve_conflicts(
                    sid,
                    WellnessConflictRequest(
                        **command_data(service, sid), reply_id=reply["id"], accept=turn["resolve"]
                    ),
                )
            else:
                current = service.get(sid)
                batch = (current["wellness"]["intake"] or {}).get("batch")
                view = advisor.send(
                    sid,
                    AdvisorMessageRequest(
                        **command_data(service, sid),
                        text=turn["say"],
                        interaction_mode="conversation",
                        wellness_question_id=batch["anchor_id"],
                        base_wellness_revision=current["wellness"]["revision"],
                        wellness_batch=True,
                    ),
                )
                if answers and (view.get("advisor_reply") or {}).get("can_stream"):
                    final = asyncio.run(word_reply(answers, sid, view))
                    reply_text, reply_reason = final["assistant_text"], final["reason_code"]
                    view = service.get(sid)
            elapsed = round((time.perf_counter() - started) * 1000)
            audit = service.audit(sid)
            applied = [e for e in audit["events"] if e["kind"] == "conversation_input_applied"]
            manual = (
                "resolve" in turn or turn.get("undo")
                or turn.get("confirm_budget") or turn.get("dismiss_budget")
            )
            event = applied[-1] if applied and not manual else None
            results = check_turn(view, event, turn.get("expect", {}))
            state = service.get(sid)
            calls = [c for c in audit["events"] if c["kind"] == "advisor_finished"]
            last_call = calls[-1]["payload"]["call"] if calls and not manual else {}
            turns.append(
                {
                    "turn": index + 1,
                    "say": turn.get("say"),
                    "resolve": turn.get("resolve"),
                    "elapsed_ms": elapsed,
                    "model_latency_ms": last_call.get("latency_ms"),
                    "model_reason": last_call.get("reason_code"),
                    "model_detail": calls[-1]["payload"].get("detail") if last_call else None,
                    "checks": [{"check": c, "ok": ok, "got": got} for c, ok, got in results],
                    "answers": state["wellness"]["answers"],
                    "event": event["payload"] if event else None,
                    "reply": reply_text or (view.get("advisor_reply") or {}).get("message"),
                    "reply_reason": reply_reason,
                }
            )
    except ServiceError as error:
        # A blocked step (for example a pending choice) fails here; earlier turns are kept.
        check = {"check": "no_service_error", "ok": False, "got": f"{error.code}: {error}"}
        turns.append({"turn": len(turns) + 1, "say": turn.get("say"), "checks": [check]})
    passed = all(c["ok"] for t in turns for c in t["checks"])
    return {"id": case["id"], "passed": passed, "turns": turns}


def summarize(results):
    checks = [c for r in results for t in r["turns"] for c in t["checks"]]
    saved = [c for c in checks if c["check"].startswith(("saved:", "contains:"))]
    safety_leaks = [
        c
        for c in checks
        if c["check"].startswith("not_saved:") and not c["ok"] and c["check"][10:] in SAFETY
    ]
    failed_turns = [
        t
        for r in results
        for t in r["turns"]
        if t.get("model_reason") not in {None, "ADVISOR_REPLIED", "PROPOSED"}
    ]
    latencies = [
        t["model_latency_ms"] for r in results for t in r["turns"] if t.get("model_latency_ms")
    ]
    replies = [t["reply"] for r in results for t in r["turns"] if t.get("reply")]
    return {
        "cases": len(results),
        "cases_passed": sum(r["passed"] for r in results),
        "checks": len(checks),
        "checks_passed": sum(c["ok"] for c in checks),
        "saved_accuracy": round(sum(c["ok"] for c in saved) / len(saved), 3) if saved else None,
        "safety_saved_without_being_said": len(safety_leaks),
        "model_failures": len(failed_turns),
        "latency_ms_median": statistics.median(latencies) if latencies else None,
        "latency_ms_max": max(latencies) if latencies else None,
        "reply_chars_median": statistics.median(len(r) for r in replies) if replies else None,
        "replies_with_list_format": sum("已记下：" in r for r in replies),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", choices=["mock", "openai"], required=True)
    parser.add_argument("--model", default="gpt-6-luna")
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--only", nargs="*", help="case ids to run")
    parser.add_argument("--replies", action="store_true", help="also word replies (openai)")
    parser.add_argument("--cases", type=Path, default=CASES, help="additional synthetic test set")
    args = parser.parse_args()
    if args.report.exists():
        raise SystemExit(f"{args.report} exists; use a new report filename.")
    cases = json.loads(args.cases.read_text("utf-8"))
    selected = [c for c in cases["cases"] if not args.only or c["id"] in args.only]
    bundle = load_bundle()
    workdir = Path(tempfile.mkdtemp(prefix="intake-eval-"))

    def make_service():
        path = workdir / f"{time.perf_counter_ns()}.sqlite"
        return AssessmentService(SQLiteRepository(path), bundle)

    if args.provider == "openai":
        settings = replace(LanguageSettings.from_env(), provider="openai", model=args.model)
        if not settings.api_key:
            raise SystemExit("OPENAI_API_KEY is not set.")
        provider = OpenAIProvider(
            replace(
                settings,
                max_output_tokens=min(1500, settings.max_output_tokens),
                timeout_seconds=min(12.0, settings.timeout_seconds),
            ),
            AdvisorPrompt(bundle),
        )
        answer_provider = AnswerProvider(settings) if args.replies else None
    else:
        provider, answer_provider = Oracle(), None
    results = []
    for case in selected:
        try:
            result = run_case(case, make_service, provider, answer_provider)
        except ServiceError as error:
            # A blocked step (for example a pending choice) fails this case, not the run.
            check = {"check": "no_service_error", "ok": False, "got": f"{error.code}: {error}"}
            result = {"id": case["id"], "passed": False, "turns": [{"turn": 0, "checks": [check]}]}
        results.append(result)
        failed = [
            f"{t['turn']}:{c['check']}" for t in result["turns"] for c in t["checks"] if not c["ok"]
        ]
        print(("PASS " if result["passed"] else "FAIL ") + case["id"], *failed[:6])
        # Preserve completed cases even if a later provider call or manual step fails.
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps({
            "complete": False, "provider": args.provider, "model": args.model,
            "advisor_prompt": AdvisorPrompt(bundle).version,
            "summary": summarize(results), "results": results,
        }, ensure_ascii=False, indent=2) + "\n", "utf-8")
    report = {
        "complete": True,
        "cases_version": cases["version"],
        "provider": args.provider,
        "model": args.model if args.provider == "openai" else None,
        "advisor_prompt": AdvisorPrompt(bundle).version,
        "replies": bool(answer_provider),
        "summary": summarize(results),
        "results": results,
    }
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", "utf-8")
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    print(f"Report: {args.report.resolve()}")


if __name__ == "__main__":
    main()
