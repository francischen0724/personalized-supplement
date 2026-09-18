import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useDemo } from "@/lib/use-demo";
import { api } from "@/lib/api";

const session = (version = 0) => ({ assessment: { session_id: "test-session", profile: { version, fields: {} }, status: "INCOMPLETE", next_action: { action: "STOP", reason_code: "TEST" } }, current_run_id: null, constraints: { max_products: 4 }, active_question: null, pending_proposal: null, input_review: null });
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
beforeEach(() => { localStorage.clear(); window.history.replaceState(null, "", "/"); vi.restoreAllMocks(); });

it("retries uncertain writes with the same request id and refreshes a cached older snapshot", async () => {
  let writes = 0;
  const requests: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith("/health")) return json({ language_provider: "mock" });
    if (path.endsWith("/api/config")) return json({ fields: { fields: [] } });
    if (path.endsWith("/api/sessions") && init?.method === "POST") { requests.push(String(init.body)); if (++writes === 1) throw new TypeError("connection lost after commit"); return json(session(0)); }
    if (path.endsWith("/runs")) return json([]);
    return json(session(2));
  });
  const { result } = renderHook(useDemo);
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => { await result.current.create(); });
  expect(result.current.uncertain).toBe(true);
  await act(async () => { await result.current.retry(); });
  expect(requests).toHaveLength(2); expect(requests[0]).toBe(requests[1]);
  expect(result.current.session?.assessment.profile.version).toBe(2); expect(result.current.uncertain).toBe(false);
});

it("refreshes stale-version conflicts without applying the attempted value locally", async () => {
  localStorage.setItem("zhiyang-session-v1", "test-session");
  let version = 1;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith("/health")) return json({ language_provider: "mock" });
    if (path.endsWith("/api/config")) return json({ fields: { fields: [] } });
    if (init?.method === "PATCH") { version = 2; return json({ detail: { code: "STALE_PROFILE_VERSION" } }, 409); }
    if (path.endsWith("/runs")) return json([]);
    return json(session(version));
  });
  const { result } = renderHook(useDemo);
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => { await result.current.command("/profile", { updates: { age: 30 } }, "PATCH"); });
  expect(result.current.session?.assessment.profile.version).toBe(2);
  expect(result.current.session?.assessment.profile.fields).toEqual({});
  expect(result.current.error).toContain("信息已在另一处更新"); expect(result.current.uncertain).toBe(false);
});

it("turns a proxy failure into a recoverable Chinese error", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
  await expect(api("/api/sessions", "POST", {})).rejects.toMatchObject({ uncertain: true, status: 502, message: "演示服务暂时不可用。请稍后重试，系统不会替你补全信息。" });
});

it("retains the original extraction request across an in-progress retry", async () => {
  localStorage.setItem("zhiyang-session-v1", "test-session");
  const bodies: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith("/health")) return json({ language_provider: "mock" });
    if (path.endsWith("/api/config")) return json({ fields: { fields: [] } });
    if (path.endsWith("/extract-profile")) {
      bodies.push(String(init?.body));
      if (bodies.length === 1) throw new TypeError("connection lost");
      if (bodies.length === 2) return json({ detail: { code: "EXTRACTION_IN_PROGRESS" } }, 409);
      return json({ session: session(1) });
    }
    if (path.endsWith("/runs")) return json([]);
    return json(session(1));
  });
  const { result } = renderHook(useDemo);
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => { await result.current.command("/extract-profile", { text: "虚构输入" }); });
  await act(async () => { await result.current.retry(); });
  expect(result.current.uncertain).toBe(true);
  await act(async () => { await result.current.retry(); });
  expect(bodies).toHaveLength(3); expect(new Set(bodies).size).toBe(1);
  expect(result.current.uncertain).toBe(false);
});
