import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AdvisorComposer, AdvisorHistory, AdvisorQuestion, AdvisorResponseCard, AdvisorResult, AdvisorSidebar } from "@/components/advisor";
import type { ActiveQuestion, Config, FieldSpec, Health, RecommendationRun, SessionView } from "@/lib/types";

const config = { fields: { fields: [{ id: "age", label: "年龄", value_type: "integer", options: {} }] } } as Config;
const session = { assessment: { session_id: "s", profile: { version: 3, fields: { age: { value: 26, status: "known", confirmed: true } } }, status: "READY_FOR_DEMO", next_action: { action: "GENERATE", reason_code: "READY" } }, active_question: null, pending_proposal: null, configuration_changed: false, current_run_id: "r", constraints: { max_products: 4 } } as SessionView;
const run = { id: "r", selected_product_ids: [], total_monthly_cost_cents: 0, insight_ids: ["sleep_duration_note"], explanations: { sleep_duration_note: "记录里保存的生活方式提示" }, exclusions: {}, daily_plan: { lines: [], days: 30, ingredient_totals: [] } } as unknown as RecommendationRun;

describe("honest conversation restoration", () => {
  it("restores progress without synthesizing messages from profile data", () => {
    render(<AdvisorHistory sessionId="s"/>);
    expect(screen.getByText("已恢复上次评估进度")).toBeVisible();
    expect(screen.getByText(/此标签页没有此前的聊天记录/)).toBeVisible();
    expect(screen.queryByText("你的输入或操作")).not.toBeInTheDocument();
  });
  it("never shows another session's transcript", () => {
    render(<AdvisorHistory sessionId="new" conversation={{ sessionId: "old", origin: "new", turns: [{ id: "t", text: "别人的输入", profileVersion: 1 }] }}/>);
    expect(screen.queryByText("别人的输入")).not.toBeInTheDocument();
  });
  it("retains the actual earlier question and answer, labeled as historical interactions", () => {
    render(<AdvisorHistory sessionId="s" conversation={{ sessionId: "s", origin: "new", turns: [{ id: "t", prompt: "这次关注什么？", text: "睡眠与精力", profileVersion: 1 }] }}/>);
    expect(screen.getByText("这次关注什么？")).toBeVisible();
    expect(screen.getByText("睡眠与精力")).toBeVisible();
    expect(screen.getAllByText("睡眠与精力")).toHaveLength(1);
    expect(screen.queryByText(/查看本页已完成/)).not.toBeInTheDocument();
    expect(screen.queryByText(/画像版本/)).not.toBeInTheDocument();
    expect(screen.queryByText("已恢复上次评估进度")).not.toBeInTheDocument();
  });
});

describe("sidebar respects the server gate", () => {
  it.each([
    ["COLLECTING", "ASK"], ["COLLECTING", "CONFIRM"], ["REVIEW_REQUIRED", "STOP"], ["INCOMPLETE", "STOP"],
  ])("does not preview products while %s / %s", (status, action) => {
    const pending = { ...session, assessment: { ...session.assessment, status, next_action: { action } } } as SessionView;
    render(<AdvisorSidebar session={pending} config={config} run={run} uncertain={false} disabled={false} onEdit={vi.fn()}/>);
    expect(screen.queryByText("已选 Demo 营养组合")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "下载方案表格" })).not.toBeInTheDocument();
    expect(screen.queryByText("26 岁")).not.toBeInTheDocument();
  });
  it("hides the current plan when a write is uncertain or the pointer differs", () => {
    const { rerender } = render(<AdvisorSidebar session={session} config={config} run={run} uncertain disabled onEdit={vi.fn()}/>);
    expect(screen.queryByText("已选 Demo 营养组合")).not.toBeInTheDocument();
    rerender(<AdvisorSidebar session={{ ...session, current_run_id: "newer" }} config={config} run={run} uncertain={false} disabled={false} onEdit={vi.fn()}/>);
    expect(screen.queryByText("已选 Demo 营养组合")).not.toBeInTheDocument();
  });
  it("treats an empty plan as a complete result", () => {
    render(<AdvisorSidebar session={session} config={config} run={run} uncertain={false} disabled={false} onEdit={vi.fn()}/>);
    expect(screen.getByText("这一次，可以不添加。")).toBeVisible();
    expect(screen.getByRole("button", { name: "下载方案表格" })).toBeVisible();
  });
});

it("keeps explanations read-only and budget changes an explicit callback", () => {
  const optimize = vi.fn(), edit = vi.fn(), describe = vi.fn();
  render(<AdvisorResult run={run} session={session} disabled={false} onOptimize={optimize} onEdit={edit} onDescribe={describe}/>);
  fireEvent.click(screen.getByText("也可以使用快捷操作"));
  fireEvent.click(screen.getByRole("button", { name: "为什么推荐这些？" }));
  expect(screen.getByText("这份方案的依据")).toBeVisible();
  expect(optimize).not.toHaveBeenCalled(); expect(edit).not.toHaveBeenCalled(); expect(describe).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "调整预算" }));
  fireEvent.change(screen.getByLabelText("每月预算（元）"), { target: { value: "0" } });
  expect(optimize).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "重新配置组合" }));
  expect(optimize).toHaveBeenCalledWith({ monthly_budget_cents: 0, max_products: 4, max_daily_demo_units: null });
});


it("shows a budget proposal without applying it until explicit confirmation", () => {
  const confirm = vi.fn(), dismiss = vi.fn();
  const proposal = { ...session, advisor_reply: { id: "p", kind: "budget", message: "请确认预算", context_fingerprint: "test", proposed_constraints: { monthly_budget_cents: 20000, max_products: 4 } } } as SessionView;
  const { rerender } = render(<AdvisorResponseCard session={proposal} disabled={false} onConfirm={confirm} onDismiss={dismiss}/>);
  expect(screen.getByText("修改为")).toBeVisible();
  expect(confirm).not.toHaveBeenCalled();
  rerender(<AdvisorResponseCard session={proposal} disabled={false} onConfirm={confirm} onDismiss={dismiss} messageInHistory/>);
  expect(screen.queryByText("请确认预算")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "确认预算并更新方案" }));
  expect(confirm).toHaveBeenCalledWith("p");
  expect(dismiss).not.toHaveBeenCalled();
});

it("submits an explicit chat option while preserving free-text input", () => {
  const answer = vi.fn(), submit = vi.fn();
  const question: ActiveQuestion = { instance_id: "q1", question_id: "pregnancy", action: "ASK", clarification_number: 0, feature_id: "pregnancy_lactation_status", text: "目前是否处于孕期或哺乳期？", help_text: "请按实际情况回答。", options: { not_applicable: "不适用", pregnant: "孕期" } };
  render(<><AdvisorQuestion question={question} field={{ id: question.feature_id, label: "孕哺状态", value_type: "enum" } as FieldSpec} disabled={false} onAnswer={answer}/><AdvisorComposer health={{ language_provider: "openai" } as Health} text="也可以自由回答" onChange={vi.fn()} onSubmit={submit} disabled={false}/></>);
  fireEvent.click(screen.getByRole("button", { name: "不适用" }));
  expect(answer).toHaveBeenCalledWith("answer", "not_applicable");
  expect(submit).not.toHaveBeenCalled();
  expect(screen.getByRole("textbox")).toBeVisible();
});

it("keeps composer visible but blocks sending while confirmation is required", () => {
  const submit = vi.fn();
  render(<AdvisorComposer health={{ language_provider: "openai" } as Health} text="改成纯素" onChange={vi.fn()} onSubmit={submit} disabled={false} blockedReason="请先确认资料"/>);
  expect(screen.getByRole("textbox")).toBeVisible();
  expect(screen.getByRole("textbox")).toBeDisabled();
  expect(screen.getByRole("button", { name: "发送" })).toBeDisabled();
  expect(submit).not.toHaveBeenCalled();
});

it("does not send a Chinese IME Enter event", () => {
  const submit = vi.fn();
  render(<AdvisorComposer health={{ language_provider: "openai" } as Health} text="没有" onChange={vi.fn()} onSubmit={submit} disabled={false}/>);
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", isComposing: true });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  expect(submit).toHaveBeenCalledOnce();
});

it("accepts numeric answers without interpreting text", () => {
  const answer = vi.fn();
  const question = { feature_id: "age", text: "你的年龄？", help_text: "填写周岁。", options: {} } as ActiveQuestion;
  render(<AdvisorQuestion question={question} field={{ id: "age", label: "年龄", value_type: "integer", minimum: 0, maximum: 120 } as FieldSpec} disabled={false} onAnswer={answer}/>);
  const submit = screen.getByRole("button", { name: "发送回答" });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByRole("spinbutton", { name: "年龄" }), { target: { value: "25.5" } });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByRole("spinbutton", { name: "年龄" }), { target: { value: "25" } });
  fireEvent.click(submit);
  expect(answer).toHaveBeenCalledWith("answer", 25);
});

it("allows explicit named safety answers without auxiliary actions or assuming none", () => {
  const answer = vi.fn();
  const question = { feature_id: "medications", text: "正在使用什么药物？", help_text: "请填写名称。", options: {} } as ActiveQuestion;
  render(<AdvisorQuestion question={question} field={{ id: "medications", label: "药物", value_type: "string_list" } as FieldSpec} disabled={false} onAnswer={answer}/>);
  for (const text of ["这一步怎么回答？", "也可以一起补充的事项", "不确定", "暂不回答", "保留进度"]) expect(screen.queryByText(text)).not.toBeInTheDocument();
  expect(answer).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "填写名称" }));
  expect(screen.getByRole("button", { name: "发送回答" })).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox", { name: "药物" }), { target: { value: "Demo " } });
  expect(screen.getByRole("textbox", { name: "药物" })).toHaveValue("Demo ");
  fireEvent.change(screen.getByRole("textbox", { name: "药物" }), { target: { value: "演示药物甲，演示药物乙" } });
  fireEvent.click(screen.getByRole("button", { name: "发送回答" }));
  expect(answer).toHaveBeenCalledWith("answer", ["演示药物甲", "演示药物乙"]);
});
