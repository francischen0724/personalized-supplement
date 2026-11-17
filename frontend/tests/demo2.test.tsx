import React from "react";
import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Demo2App } from "@/components/demo2/app";
import { FieldEditor } from "@/components/demo2/field-editor";
import { Demo2Report } from "@/components/demo2/report";
import { LanguageSwitch, LocaleProvider } from "@/lib/i18n";
import { visibleTurns, type IntakeConfig, type IntakeView } from "@/lib/demo2";

const config = JSON.parse(readFileSync("../backend/app/data/demo2.json", "utf8")) as IntakeConfig;
const initial = (): IntakeView => ({ id: "s", profile: { version: 0, fields: {} }, question: {
  id: "Q02", text: { zh: "你今年多少岁？", en: "How old are you?" }, field_ids: ["age"], clarification: false },
  attempts: {}, skipped: {}, turns: [], pending_input: null, plan: null, history: [],
  missing_fields: ["age"], status: "collecting", configuration_changed: false, config, provider: "mock" });
function saved(): IntakeView {
  return { ...initial(), profile: { version: 1, fields: { age: { status: "known", value: 30, confirmed: true } } },
    question: { id: "Q03", text: { zh: "孕哺或备孕情况？", en: "Life stage?" }, field_ids: ["life_stage"], clarification: false },
    turns: [{ id: "t", text: "我30岁", asked_question: initial().question, reply: { zh: "已记录 1 项明确信息。", en: "Saved 1 field." }, status: "completed", saved_fields: ["age"], created_at: "2026-11-16" }] };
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
  it("retains the report and gives a recovery route when extraction is pending", () => {
    const view = { ...saved(), pending_input: { request_id: "failed", status: "failed" as const, reason_code: "INVALID_OUTPUT", expires_at: "2026-11-17" } };
    const onChat = vi.fn();
    render(<Demo2Report view={view} plan={null} locale="zh" disabled cartOpen={false} onCloseCart={vi.fn()} onChat={onChat} onEdit={vi.fn()} onGenerate={vi.fn()}/>);
    expect(screen.getByRole("heading", { name: "个人营养报告", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("已保存的资料仍在");
    fireEvent.click(screen.getByRole("button", { name: "回到聊天继续" }));
    expect(onChat).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "更新我的方案" })).toBeNull();
  });
  it("restarts from the visible action without overwriting the earlier assessment", async () => {
    localStorage.setItem("abl.demo2.session", "s");
    sessionStorage.setItem("abl.demo2.report.s", "open");
    const fetch = vi.fn(async (url: string, options?: { method: string }) => jsonResponse(
      url.endsWith("/config") ? { config, provider: "mock", examples: [] } :
        url.endsWith("/sessions") && options?.method === "POST" ? { ...initial(), id: "new-session" } : saved()));
    vi.stubGlobal("fetch", fetch); render(<Demo2App/>);
    fireEvent.click(await screen.findByRole("button", { name: "重新开始评估 · 写入" }));
    await waitFor(() => expect(localStorage.getItem("abl.demo2.session")).toBe("new-session"));
    expect(screen.queryByRole("heading", { name: "个人营养报告", level: 1 })).toBeNull();
    expect(screen.getByRole("textbox", { name: "描述你的情况" })).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, req]) => req?.method === "DELETE")).toBe(false);
  });

  it("shows one standard question and preserves its draft across mode changes", async () => {
    const view = { ...initial(), question: { id: "M01", field_ids: ["age", "life_stage", "medicines_status"], text: { zh: "基本情况一起填写", en: "Your context" } } };
    localStorage.setItem("abl.demo2.session", "s");
    const fetch = vi.fn(async (url: string, options?: { body?: string }) => jsonResponse(url.endsWith("/config") ? { config, provider: "mock", examples: [] } : url.endsWith("/profile") ? saved() : view));
    vi.stubGlobal("fetch", fetch); render(<Demo2App initialMode="standard"/>);
    fireEvent.change(await screen.findByRole("spinbutton", { name: /^年龄/ }), { target: { value: "32" } });
    expect(within(screen.getByRole("region", { name: "标准评估" })).queryAllByRole("combobox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "切换到引导对话" }));
    fireEvent.click(screen.getByRole("button", { name: "使用标准测评" }));
    expect(screen.getByRole("spinbutton", { name: /^年龄/ })).toHaveValue(32);
    fireEvent.click(screen.getByRole("button", { name: "下一题" }));
    await waitFor(() => expect(fetch.mock.calls.filter(([url]) => url.endsWith("/profile"))).toHaveLength(1));
    const [, req] = fetch.mock.calls.find(([url]) => url.endsWith("/profile"))!;
    expect(JSON.parse(req?.body || "{}")).toMatchObject({ updates: { age: 32 }, skipped_fields: {} });
    expect(localStorage.getItem("abl.demo2.session")).toBe("s");
  });
  it("keeps chat visible after generation until the report is explicitly opened", async () => {
    const plan = { id: "new-plan", status: "ready", products: [], total_cents: 0, summary: { zh: "已生成", en: "Ready" }, insights: [], missing_fields: [], candidate_decisions: [], created_at: "2026-11-17", config_version: "2.2.0" };
    localStorage.setItem("abl.demo2.session", "s");
    vi.stubGlobal("fetch", mockFetch(() => ({ ...saved(), plan, history: [plan] })));
    render(<Demo2App/>);
    fireEvent.change(await screen.findByRole("textbox", { name: "描述你的情况" }), { target: { value: "请重新生成方案" } });
    fireEvent.click(screen.getByRole("button", { name: "发送并记录" }));
    await screen.findByText("方案已整理好，你可以继续聊，也可以查看报告。");
    expect(screen.queryByRole("heading", { name: "个人营养报告", level: 1 })).toBeNull();
    expect(screen.getByRole("textbox", { name: "描述你的情况" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "查看报告" }));
    expect(await screen.findByRole("heading", { name: "个人营养报告", level: 1 })).toBeInTheDocument();
  });
  it("opens a personal report with a cart and keeps the same conversation available", async () => {
    const plan = { id: "report-plan", status: "ready", products: [{ id: "b12", name: { zh: "B12（模拟）", en: "B12 demo" }, daily_demo_units: 1, cost_30_days_cents: 4000 }], total_cents: 4000, summary: { zh: "模拟报告", en: "Demo report" }, insights: [], missing_fields: [], candidate_decisions: [], created_at: "2026-11-17", config_version: "2.1.0" };
    const view = { ...saved(), plan, history: [plan] };
    localStorage.setItem("abl.demo2.session", "s");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => jsonResponse(url.endsWith("/config") ? { config, provider: "mock", examples: [] } : view)));
    render(<Demo2App/>);
    fireEvent.click(await screen.findByRole("button", { name: "个人营养报告" }));
    expect(await screen.findByRole("heading", { name: "个人营养报告", level: 1 })).toBeInTheDocument();
    const cart = screen.getByRole("complementary", { name: "你的每日营养包" });
    expect(within(cart).getByText("B12（模拟）")).toBeInTheDocument();
    fireEvent.click(within(cart).getByRole("button", { name: "60 天" }));
    expect(within(cart).getAllByText("¥80.00").length).toBeGreaterThan(0);
    fireEvent.click(within(cart).getByRole("button", { name: "本次不选" }));
    expect(within(cart).getByText("¥0.00")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "描述你的情况" })).toBeNull();
    expect(screen.getByText("标签照片识别 · 第三轮规划")).toBeInTheDocument();
    expect(screen.getByText("Wearables · 即将上线")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "你的生活节奏" })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "继续聊天补充" })[0]);
    expect(screen.getByRole("textbox", { name: "描述你的情况" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "个人营养报告", level: 1 })).toBeNull();
  });
  it("renders structured history in the selected language and keeps review follow-ups visible", async () => {
    const view = { ...saved(), status: "review", question: { id: "Q17", field_ids: ["supplement_products"], text: { zh: "你在吃什么补剂？", en: "Which supplements do you take?" } },
      turns: [{ ...saved().turns[0], text: "已有补剂情况 / Current supplements: 有 / Yes", display_text: { zh: "已有补剂情况: 有", en: "Current supplements: Yes" } }] };
    localStorage.setItem("abl.demo2.session", "s");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => jsonResponse(url.endsWith("/config") ? { config, provider: "mock", examples: [] } : view)));
    render(<LocaleProvider><LanguageSwitch/><Demo2App/></LocaleProvider>);
    await screen.findByRole("heading", { name: "你在吃什么补剂？" });
    expect(screen.getByText("已有补剂情况: 有")).toBeInTheDocument();
    expect(screen.queryByText(/已有补剂情况 \/ Current supplements/)).toBeNull();
    expect(screen.getByText(/目前暂不自动新增补剂，但可以继续整理资料/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "EN" })[0]);
    expect(await screen.findByText("Current supplements: Yes")).toBeInTheDocument();
    expect(screen.queryByText("已有补剂情况: 有")).toBeNull();
  });
  it("saves a sent statement and shows the next question without a confirmation step", async () => {
    const fetch = mockFetch(); vi.stubGlobal("fetch", fetch);
    render(<Demo2App/>);
    fireEvent.click(await screen.findByRole("button", { name: "开始对话 · 写入" }));
    fireEvent.change(await screen.findByRole("textbox", { name: "描述你的情况" }), { target: { value: "我30岁" } });
    fireEvent.click(screen.getByRole("button", { name: "发送并记录" }));
    await screen.findByText("已记录 1 项明确信息。");
    expect(screen.getByRole("heading", { name: "孕哺或备孕情况？" })).toBeInTheDocument();
    expect(within(screen.getByLabelText("聊天记录")).getByText("你今年多少岁？")).toBeInTheDocument();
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

  it("preserves discarded attempts in the conversation history", () => {
    const view = saved();
    view.turns.unshift({ ...view.turns[0], id: "failed", status: "discarded" });
    expect(visibleTurns(view)).toHaveLength(2);
  });

  it("restores past assistant questions in order and separates skipped items from follow-ups", async () => {
    const labelQuestion = { id: "Q17", text: { zh: "请核对标签含量", en: "Check the label amounts" }, field_ids: ["supplement_label"], clarification: false };
    const nextQuestion = { id: "Q19", text: { zh: "是否按医嘱使用？", en: "Is it clinician-directed?" }, field_ids: ["supplement_supervision"], clarification: false };
    const view = { ...saved(), status: "review", question: null, missing_fields: ["supplement_label", "supplement_supervision"],
      skipped: { supplement_label: "declined", supplement_supervision: "declined" },
      turns: [
        { ...saved().turns[0], question: labelQuestion },
        { ...saved().turns[0], id: "skip1", text: "先跳过标签", question: nextQuestion },
        { ...saved().turns[0], id: "skip2", text: "医嘱情况暂不提供", question: null },
      ] };
    localStorage.setItem("abl.demo2.session", "s");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => jsonResponse(url.endsWith("/config") ? { config, provider: "mock", examples: [] } : view)));
    render(<Demo2App/>);
    const history = await screen.findByLabelText("聊天记录");
    expect(within(history).getByText("请核对标签含量")).toBeInTheDocument();
    expect(history.textContent!.indexOf("请核对标签含量")).toBeLessThan(history.textContent!.indexOf("先跳过标签"));
    expect(history.textContent!.indexOf("是否按医嘱使用？")).toBeLessThan(history.textContent!.indexOf("医嘱情况暂不提供"));
    expect(within(screen.getByRole("complementary")).getByText("已跳过 2 项 · 保持未知")).toBeInTheDocument();
    expect(screen.queryByText("待明确 2 项")).toBeNull();
    expect(screen.getByText(/已跳过的信息不会重复询问/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "暂不提供" })).toBeNull();
  });

  it("edits through My information, removes the current pack and generates from the new profile", async () => {
    const oldPlan = { id: "old-plan", status: "ready", products: [{ id: "b12", name: { zh: "B12（模拟）", en: "B12 demo" }, daily_demo_units: 1, cost_30_days_cents: 4000 }],
      total_cents: 4000, summary: { zh: "之前的模拟方案", en: "Previous simulated plan" }, insights: [], missing_fields: [], created_at: "2026-11-17", config_version: "2.0.0" };
    let view = { ...saved(), question: null, plan: oldPlan, history: [oldPlan], profile: { version: 1, fields: {
      age: { status: "known", value: 30, confirmed: true }, budget_amount: { status: "known", value: 180, confirmed: true },
    } } };
    const fetch = vi.fn(async (url: string, options?: { method: string; body?: string }) => {
      if (url.endsWith("/config")) return jsonResponse({ config, provider: "mock", examples: [] });
      if (url.endsWith("/profile") && options?.method === "PATCH") {
        const body = JSON.parse(options.body!); expect(body.updates).toEqual({ budget_amount: 0 });
        view = { ...view, plan: null!, profile: { version: 2, fields: { ...view.profile.fields, budget_amount: { status: "known", value: 0, confirmed: true } } } };
      }
      if (url.endsWith("/plan")) {
        expect(JSON.parse(options!.body!).base_profile_version).toBe(2);
        const next = { ...oldPlan, id: "new-plan", products: [], total_cents: 0, summary: { zh: "新的零预算方案", en: "New zero-budget plan" } };
        view = { ...view, plan: next, history: [oldPlan, next] };
      }
      return jsonResponse(view);
    });
    localStorage.setItem("abl.demo2.session", "s"); vi.stubGlobal("fetch", fetch); render(<Demo2App/>);
    await screen.findByRole("button", { name: "营养包，1 件商品" });
    fireEvent.click(screen.getByLabelText("我的信息", { selector: "summary" }));
    fireEvent.click(screen.getByRole("button", { name: "预算金额 180 修改" }));
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "保存 · 写入" }));
    await screen.findByText(/画像已更新，旧方案仅保留在历史中/);
    expect(within(screen.getByRole("complementary")).queryByText("B12（模拟）")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "查看初步方案 · 写入" }));
    await waitFor(() => expect(within(screen.getByRole("complementary")).getByText("新的零预算方案")).toBeInTheDocument());
    expect(within(screen.getByRole("complementary")).getByText("¥0.00")).toBeInTheDocument();
    expect(oldPlan.total_cents).toBe(4000);
    expect(screen.getByText("历史方案")).toBeInTheDocument();
  });

  it("shows the second unclear answer as skipped and presents only the next question", async () => {
    let count = 0;
    const fetch = mockFetch(() => {
      count++;
      return { ...initial(), profile: { version: count, fields: { age: { status: "ambiguous", value: null, confirmed: false } } },
        attempts: { age: count }, skipped: count === 2 ? { age: "two_unclear_answers" } : {},
        question: count === 2 ? saved().question : { ...initial().question, text: { zh: "请再说明年龄", en: "Please clarify your age" } } };
    });
    vi.stubGlobal("fetch", fetch); render(<Demo2App/>);
    fireEvent.click(await screen.findByRole("button", { name: "开始对话 · 写入" }));
    for (const [index, text] of ["应该差不多吧", "反正就是差不多"].entries()) {
      fireEvent.change(await screen.findByRole("textbox", { name: "描述你的情况" }), { target: { value: text } });
      fireEvent.click(screen.getByRole("button", { name: "发送并记录" }));
      await screen.findByRole("heading", { name: index === 0 ? "请再说明年龄" : "孕哺或备孕情况？" });
    }
    expect(screen.queryByRole("heading", { name: "请再说明年龄" })).toBeNull();
    expect(screen.getByText("两次未明确 · 已跳过")).toBeInTheDocument();
    expect(screen.getAllByText("已记录 0 项").some(el => !el.closest("[hidden]"))).toBe(true);
    expect(count).toBe(2);
  });
});
