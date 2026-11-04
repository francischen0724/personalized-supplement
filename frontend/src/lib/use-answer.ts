"use client";
import { useEffect, useRef, useState } from "react";
import { api, newRequestId } from "./api";
import { readAnswerStream } from "./answer-stream";
import type { SessionView } from "./types";

export function useAnswer(refresh: () => Promise<unknown>) {
  const [live, setLive] = useState<{ replyId: string; text: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<{ controller: AbortController; session: SessionView } | undefined>(undefined);
  useEffect(() => () => active.current?.controller.abort(), []);
  async function start(session: SessionView) {
    if (active.current || !session.advisor_reply?.can_stream) return;
    const controller = new AbortController(), replyId = session.advisor_reply.id;
    active.current = { controller, session }; setBusy(true); setError(""); setLive({ replyId, text: "" });
    try {
      const response = await fetch(`/backend/api/sessions/${session.assessment.session_id}/advisor/stream`, {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: newRequestId(), base_profile_version: session.assessment.profile.version, reply_id: replyId }),
      });
      await readAnswerStream(response, event => {
        if (event.type === "delta") setLive(previous => ({ replyId, text: (previous?.text || "") + event.text }));
        if (event.type === "done" && event.turn.status !== "completed") setError(event.turn.reason_code === "STALE_ANSWER"
          ? "资料或方案已变化，这条回答已停止。请基于当前方案重新提问。" : "这条回答未完成，可以重新生成。资料与方案没有因此修改。");
      });
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "回答未完成，请重试。");
    } finally {
      await refresh().catch(() => {});
      active.current = undefined; setBusy(false); setLive(undefined);
    }
  }
  async function stop() {
    const current = active.current;
    if (!current) return;
    // Cancel the server reservation even if a proxy has not noticed the browser disconnect.
    const { session } = current;
    try {
      await api(`/api/sessions/${session.assessment.session_id}/advisor/stream/cancel`, "POST", {
        request_id: newRequestId(), base_profile_version: session.assessment.profile.version, reply_id: session.advisor_reply!.id,
      });
    } catch { setError("停止状态尚未确认，请同步进度。"); }
    finally { current.controller.abort(); }
  }
  return { live, busy, error, start, stop, clearError: () => setError("") };
}
