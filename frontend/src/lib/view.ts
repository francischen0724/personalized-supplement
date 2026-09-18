import type { RunView, SessionView } from "./types";

// A rendering projection of the server's decision, never an assessment policy.
export function assessmentScreen(session: SessionView) {
  const action = session.assessment.next_action.action;
  if (action === "CONFIRM") {
    if (session.pending_proposal) return "confirmation";
    if (session.input_review?.status === "fallback") return "fallback";
    if (session.input_review?.status === "processing") return "processing";
  }
  if ((action === "ASK" || action === "CLARIFY") && session.active_question) return "question";
  if (action === "GENERATE" && session.assessment.status === "READY_FOR_DEMO") return "ready";
  if (action === "STOP" && session.assessment.status === "REVIEW_REQUIRED") return "review";
  if (action === "STOP" && session.assessment.status === "INCOMPLETE") return "incomplete";
  return "refresh";
}
export function currentRun(session: SessionView, runs: RunView[]) {
  return runs.find(item => item.is_current && item.run.id === session.current_run_id)?.run;
}
