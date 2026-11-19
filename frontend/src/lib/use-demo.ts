"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, newRequestId } from "./api";
import type { Audit, Config, Health, RunView, SessionView } from "./types";

const STORAGE_KEY = "zhiyang-session-v1";
type FailedCommand = { path: string; method: string; body: object; sessionId?: string };

export function useDemo() {
  const [config, setConfig] = useState<Config>();
  const [health, setHealth] = useState<Health>();
  const [session, setSession] = useState<SessionView>();
  const [runs, setRuns] = useState<RunView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Code of the last failed command, so answer-level problems can be shown in place.
  const [errorCode, setErrorCode] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [linkedSession, setLinkedSession] = useState(false);
  // The session came from an explicit ?session= link (a reload or shared link), not only
  // from browser storage: only then does the app reopen the page the user was on.
  const [linkedFromUrl, setLinkedFromUrl] = useState(false);
  const busyRef = useRef(false);
  const syncSequence = useRef(0);
  const failedRef = useRef<FailedCommand | null>(null);

  const sync = useCallback(async (id: string) => {
    const sequence = ++syncSequence.current;
    const [fresh, history] = await Promise.all([api<SessionView>(`/api/sessions/${id}`), api<RunView[]>(`/api/sessions/${id}/runs`)]);
    if (sequence === syncSequence.current) { setSession(fresh); setRuns(history); }
    return fresh;
  }, []);

  const initialize = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [configuration, status] = await Promise.all([api<Config>("/api/config"), api<Health>("/health")]);
      setConfig(configuration); setHealth(status);
      const queryId = new URLSearchParams(window.location.search).get("session");
      let savedId: string | null = null;
      try { savedId = localStorage.getItem(STORAGE_KEY); } catch { /* Session still works without browser storage. */ }
      if (queryId || savedId) {
        try { await sync(queryId || savedId!); setLinkedFromUrl(Boolean(queryId)); setLinkedSession(true); }
        catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            try { localStorage.removeItem(STORAGE_KEY); } catch { /* Optional persistence. */ }
            window.history.replaceState(null, "", window.location.pathname);
            setError("上次评估已不可用，可以重新开始。");
          } else throw err;
        }
      }
    } catch (err) { setError(err instanceof Error ? err.message : "暂时无法连接服务，请重试。"); }
    finally { setLoading(false); }
  }, [sync]);
  useEffect(() => { void initialize(); }, [initialize]);

  const execute = useCallback(async (operation: FailedCommand): Promise<SessionView | undefined> => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(""); setErrorCode("");
    try {
      const result = await api<SessionView | { session: SessionView }>(operation.path, operation.method, operation.body);
      const returned = "session" in result ? result.session : result;
      const id = returned.assessment.session_id;
      // Idempotent command replays may contain an older snapshot: always render a fresh GET.
      const fresh = await sync(id);
      try { localStorage.setItem(STORAGE_KEY, id); } catch { /* Optional persistence. */ }
      window.history.replaceState(null, "", `?session=${encodeURIComponent(id)}`);
      failedRef.current = null; setUncertain(false);
      return fresh;
    } catch (err) {
      const failure = err instanceof ApiError ? err : new ApiError(0, "NETWORK_ERROR", "连接中断，暂时无法确认操作是否完成。");
      if (failure.uncertain || failure.code === "EXTRACTION_IN_PROGRESS") {
        failedRef.current = operation; setUncertain(true);
        if (operation.sessionId) {
          try { await sync(operation.sessionId); } catch { setRuns([]); }
        }
      } else {
        failedRef.current = null; setUncertain(false);
        if (operation.sessionId) {
          try { await sync(operation.sessionId); } catch { setRuns([]); }
        }
      }
      setError(failure.message); setErrorCode(failure.code);
    } finally { busyRef.current = false; setBusy(false); }
  }, [sync]);

  const create = () => uncertain ? Promise.resolve(undefined) : execute({ path: "/api/sessions", method: "POST", body: { request_id: newRequestId() } });
  const command = (suffix: string, payload: object = {}, method = "POST", target = session) => {
    if (!target || uncertain) return Promise.resolve(undefined);
    const id = target.assessment.session_id;
    return execute({ path: `/api/sessions/${id}${suffix}`, method, sessionId: id,
      body: { ...payload, request_id: newRequestId(), base_profile_version: target.assessment.profile.version } });
  };
  const refresh = async () => {
    if (!session || busyRef.current) return;
    setError("");
    try { await sync(session.assessment.session_id); } catch (err) { setError((err as Error).message); }
  };
  // GET is read-only, including when another tab owns an outstanding provider call.
  useEffect(() => {
    if (!session || busy || (session.input_review?.status !== "processing" && !session.advisor_turns?.some(t => t.status === "streaming"))) return;
    const id = session.assessment.session_id;
    const timer = window.setInterval(() => { void sync(id).catch(() => setError("暂时无法刷新整理进度，请检查连接。")); }, 2500);
    return () => window.clearInterval(timer);
  }, [session?.assessment.session_id, session?.input_review?.status, session?.advisor_turns, busy, sync]);

  const audit = () => api<Audit>(`/api/sessions/${session!.assessment.session_id}/audit`);
  return { config, health, session, runs, loading, busy, error, errorCode, uncertain, linkedSession, linkedFromUrl, initialize, create, command, refresh, audit,
    retry: () => failedRef.current ? execute(failedRef.current) : Promise.resolve(undefined),
    clearError: () => { if (!uncertain) setError(""); } };
}
export type Demo = ReturnType<typeof useDemo>;
