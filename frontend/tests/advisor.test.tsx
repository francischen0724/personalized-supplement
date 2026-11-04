import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AdvisorHistory, AdvisorResponseCard, AdvisorResult, AdvisorSidebar } from "@/components/advisor";
import type { Config, RecommendationRun, SessionView } from "@/lib/types";

const config = { fields: { fields: [{ id: "age", label: "年龄", value_type: "integer", options: {} }] } } as Config;
const session = { assessment: { session_id: "s", profile: { version: 3, fields: { age: { value: 26, status: "known", confirmed: true } } }, status: "READY_FOR_DEMO", next_action: { action: "GENERATE", reason_code: "READY" } }, active_question: null, pending_proposal: null, configuration_changed: false, current_run_id: "r", constraints: { max_products: 4 } } as SessionView;
const run = { id: "r", selected_product_ids: [], total_monthly_cost_cents: 0, insight_ids: ["sleep_duration_note"], explanations: { sleep_duration_note: "记录里保存的生活方式提示" }, exclusions: {}, daily_plan: { lines: [], days: 30, ingredient_totals: [] } } as unknown as RecommendationRun;

describe("honest conversation restoration", () => {
  it("restores progress without synthesizing messages from profile data", () => {
    render(<AdvisorHistory sessionId="s"/>);
    expect(screen.getByText("已恢复上次评估进度")).toBeVisible();
    expect(screen.getByText(/此前的聊天文字暂不恢复/)).toBeVisible();
    expect(screen.queryByText("你的输入或操作")).not.toBeInTheDocument();
  });
  it("never shows another session's transcript", () => {
    render(<AdvisorHistory sessionId="new" conversation={{ sessionId: "old", origin: "new", turns: [{ id: "t", text: "别人的输入", profileVersion: 1 }] }}/>);
    expect(screen.queryByText("别人的输入")).not.toBeInTheDocument();
  });
  it("retains the actual earlier question and answer, labeled as historical interactions", () => {
    render(<AdvisorHistory sessionId="s" conversation={{ sessionId: "s", origin: "new", turns: [{ id: "t", prompt: "这次关注什么？", text: "睡眠与精力", profileVersion: 1 }] }}/>);
    expect(screen.getByText("这次关注什么？")).not.toBeVisible();
    fireEvent.click(screen.getByText("查看本页已完成的交流（1）"));
    expect(screen.getByText("这次关注什么？")).toBeVisible();
    expect(screen.getByText("睡眠与精力")).toBeVisible();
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
  render(<AdvisorResponseCard session={proposal} disabled={false} onConfirm={confirm} onDismiss={dismiss}/>);
  expect(screen.getByText("修改为")).toBeVisible();
  expect(confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认预算并更新方案" }));
  expect(confirm).toHaveBeenCalledWith("p");
  expect(dismiss).not.toHaveBeenCalled();
});
