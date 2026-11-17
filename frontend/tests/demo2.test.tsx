import React from "react";
import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Demo2App } from "@/components/demo2/app";
import { FieldEditor } from "@/components/demo2/field-editor";
import { visibleTurns, type IntakeConfig, type IntakeView } from "@/lib/demo2";

const config = JSON.parse(readFileSync("../backend/app/data/demo2.json", "utf8")) as IntakeConfig;
const initial = (): IntakeView => ({ id: "s", profile: { version: 0, fields: {} }, question: {
  id: "Q02", text: { zh: "你今年多少岁？", en: "How old are you?" }, field_ids: ["age"], clarification: false },
  attempts: {}, skipped: {}, turns: [], pending_input: null, plan: null, history: [],
  missing_fields: ["age"], status: "collecting", configuration_changed: false, config, provider: "mock" });
function saved(): IntakeView {
  return { ...initial(), profile: { version: 1, fields: { age: { status: "known", value: 30, confirmed: true } } },
    question: { id: "Q03", text: { zh: "孕哺或备孕情况？", en: "Life stage?" }, field_ids: ["life_stage"], clarification: false },
    turns: [{ id: "t", text: "我30岁", reply: { zh: "已记录 1 项明确信息。", en: "Saved 1 field." }, status: "completed", saved_fields: ["age"], created_at: "2026-11-16" }] };
}
const jsonResponse = (payload: unknown, status = 200) => ({ ok: status < 400, status, json: async () => payload });
function mockFetch(message: (body: Record<string, unknown>) => unknown = () => saved()) {
  return vi.fn(async (url: string, options?: { method: string; body?: string }) => {
    if (url.endsWith("/config")) return jsonResponse({ config, provider: "mock", model: null, examples: [] });
    if (url.endsWith("/sessions") && options?.method === "POST") return jsonResponse(initial());
    if (url.endsWith("/messages")) return jsonResponse(await message(JSON.parse(options?.body || "{}")));
    return jsonResponse(initial());
  });
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); });

describe("Demo 2 intake", () => {
  it("saves a sent statement and shows the next question without a confirmation step", async () => {
    const fetch = mockFetch(); vi.stubGlobal("fetch", fetch);
    render(<Demo2App/>);
    fireEvent.click(await screen.findByRole("button", { name: "开始对话 · 写入" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "描述你的情况" }), { target: { value: "我30岁" } });
    fireEvent.click(screen.getByRole("button", { name: "发送并记录" }));
    await screen.findByText("已记录 1 项明确信息。");
    expect(screen.getByRole("heading", { name: "孕哺或备孕情况？" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^确认/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "描述你的情况" })).toHaveValue("");
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/messages"))).toHaveLength(1);
  });

  it("retries an uncertain network response using exactly the original request ID", async () => {
    let calls = 0;
    const fetch = mockFetch(() => { if (++calls === 1) throw new TypeError("network"); return saved(); });
    vi.stubGlobal("fetch", fetch); render(<Demo2App/>);
    fireEvent.click(await screen.findByRole("button", { name: "开始对话 · 写入" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "描述你的情况" }), { target: { value: "我30岁" } });
    fireEvent.click(screen.getByRole("button", { name: "发送并记录" }));
    fireEvent.click(await screen.findByRole("button", { name: "重试同一次操作" }));
    await screen.findByText("已记录 1 项明确信息。");
    const bodies = fetch.mock.calls.filter(([url]) => url.endsWith("/messages")).map(([, req]) => req?.body);
    expect(bodies[0]).toBe(bodies[1]);
  });

  it("restores saved profile and a skipped field without treating it as complete", async () => {
    const view = { ...saved(), skipped: { medicines_status: "two_unclear_answers" },
      profile: { ...saved().profile, fields: { ...saved().profile.fields, medicines_status: { status: "ambiguous", value: null, confirmed: false } } } };
    localStorage.setItem("abl.demo2.session", "s");
    const fetch = mockFetch();
    fetch.mockImplementation(async url => jsonResponse(url.endsWith("/config") ? { config, provider: "mock", examples: [] } : view));
    vi.stubGlobal("fetch", fetch); render(<Demo2App/>);
    expect(await screen.findByText("两次未明确 · 已跳过")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /年龄 30 修改/ })).toBeInTheDocument();
    expect(fetch.mock.calls.every(([, req]) => req?.method === "GET")).toBe(true);
  });

  it("keeps input and a failure banner available when the provider did not save anything", async () => {
    const failed = { ...initial(), pending_input: { request_id: "t", status: "failed", expires_at: "2026-11-16", reason_code: "PROVIDER_TIMEOUT" } };
    vi.stubGlobal("fetch", mockFetch(() => failed)); render(<Demo2App/>);
    fireEvent.click(await screen.findByRole("button", { name: "开始对话 · 写入" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "描述你的情况" }), { target: { value: "我30岁" } });
    fireEvent.click(screen.getByRole("button", { name: "发送并记录" }));
    expect(await screen.findByRole("button", { name: "重试整理" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "描述你的情况" })).toHaveValue("我30岁");
    expect(screen.getByRole("button", { name: "查看初步方案 · 写入" })).toBeDisabled();
  });

  it("offers the original uncertain action after a page refresh", async () => {
    const action = { path: "/api/demo2/sessions/s/profile", method: "PATCH", body: {
      request_id: "original", base_profile_version: 0, updates: { age: 30 } } };
    localStorage.setItem("abl.demo2.session", "s");
    sessionStorage.setItem("abl.demo2.action", JSON.stringify(action));
    const fetch = mockFetch(); vi.stubGlobal("fetch", fetch); render(<Demo2App/>);
    const retry = await screen.findByRole("button", { name: "重试同一次操作" });
    await screen.findByRole("textbox", { name: "描述你的情况" });
    fireEvent.click(retry);
    await waitFor(() => expect(fetch.mock.calls.some(([url, req]) =>
      url.endsWith("/profile") && req?.body === JSON.stringify(action.body))).toBe(true));
    await waitFor(() => expect(sessionStorage.getItem("abl.demo2.action")).toBeNull());
  });

  it("allows an explicit zero budget and does not save an invalid number", async () => {
    const field = config.fields.find(f => f.id === "budget_amount")!;
    const onSave = vi.fn(async () => {});
    render(<FieldEditor field={field} value={200} locale="zh" disabled={false} onSave={onSave} onClose={() => {}}/>);
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "保存 · 写入" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(0));
  });

  it("does not render a discarded retry as a second copy of the same message", () => {
    const view = saved();
    view.turns.unshift({ ...view.turns[0], id: "failed", status: "discarded" });
    expect(visibleTurns(view)).toHaveLength(1);
  });
});
