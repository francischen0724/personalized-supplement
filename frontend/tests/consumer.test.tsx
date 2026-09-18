import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FieldInput } from "@/components/field-input";
import { ConfirmationCard } from "@/components/confirmation";
import { BudgetEditor, Results } from "@/components/results";
import { DataNotice } from "@/components/shared";
import { observation, validInput } from "@/lib/display";
import { assessmentScreen, currentRun } from "@/lib/view";
import type { Config, FieldSpec, Health, PendingProposal, ProfileValue, RecommendationRun, RunView, SessionView } from "@/lib/types";

const fieldDefaults = { minimum: null, maximum: null, min_items: 0, max_items: null, safety_critical: false };
const fish: FieldSpec = { ...fieldDefaults, id: "fish_frequency", label: "鱼类摄入", value_type: "enum", options: { less_than_weekly: "少于每周一次", three_or_more: "每周三次及以上" }, purpose: "演示信息" };
const medications: FieldSpec = { ...fieldDefaults, id: "medications", label: "用药信息", value_type: "string_list", purpose: "范围检查" };
const known = (value: unknown): ProfileValue => ({ value, status: "known", confirmed: false });
const ambiguous: ProfileValue = { status: "ambiguous", value: null, confirmed: false };
const config = { fields: { fields: [fish] } } as Config;
const proposal: PendingProposal = { id: "proposal-1", update: { base_profile_version: 1, evidence_id: "evidence-1", fields: { fish_frequency: known("three_or_more") } }, quotes: { fish_frequency: "每周吃三次鱼" }, conflicts: { fish_frequency: { previous: known("less_than_weekly"), proposed: known("three_or_more") } } };
const base = { assessment: { session_id: "s", profile: { version: 1, fields: {} }, status: "READY_FOR_DEMO", next_action: { action: "GENERATE", reason_code: "READY" } }, current_run_id: "r", pending_proposal: null, active_question: null, input_review: null, constraints: { max_products: 4 } } as SessionView;

describe("explicit information", () => {
  it("keeps missing and ambiguous values unresolved, never zero", () => {
    expect(observation(fish, ambiguous)).toBe("还需要进一步确认");
    expect(observation(fish)).toBe("尚待确认");
  });
  it("does not default unanswered safety lists to none", () => {
    const onChange = vi.fn(); render(<FieldInput field={medications} value={undefined} onChange={onChange}/>);
    expect(screen.getByLabelText("没有")).not.toBeChecked(); expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("没有")); expect(onChange).toHaveBeenCalledWith([]);
  });
  it("requires a name when the user chooses to enter medication", () => {
    expect(validInput(medications, [""])).toBe(false); expect(validInput(medications, [])).toBe(true);
    expect(validInput(medications, ["虚构药物"])).toBe(true);
  });
  it("accepts explicit false and rejects missing boolean", () => {
    const field: FieldSpec = { ...fieldDefaults, id: "late_caffeine", label: "晚间咖啡因", value_type: "boolean", purpose: "记录" };
    expect(validInput(field, false)).toBe(true); expect(validInput(field, undefined)).toBe(false);
  });
});

describe("candidate confirmation", () => {
  it("blocks unresolved conflicts and sends explicit keep without an edit", () => {
    const onConfirm = vi.fn(); render(<ConfirmationCard proposal={proposal} config={config} disabled={false} onConfirm={onConfirm} onReject={vi.fn()}/>);
    expect(screen.getByRole("button", { name: "确认并继续" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("保留之前的信息")); fireEvent.click(screen.getByRole("button", { name: "确认并继续" }));
    expect(onConfirm).toHaveBeenCalledWith({ proposal_id: "proposal-1", edits: {}, resolutions: { fish_frequency: "keep_existing" }, kind: "correction" });
  });
  it("sends an edited value instead of conflicting resolution and edit", () => {
    const onConfirm = vi.fn(); render(<ConfirmationCard proposal={proposal} config={config} disabled={false} onConfirm={onConfirm} onReject={vi.fn()}/>);
    fireEvent.click(screen.getByLabelText("我自己修改")); fireEvent.click(screen.getByLabelText("少于每周一次")); fireEvent.click(screen.getByRole("button", { name: "确认并继续" }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ edits: { fish_frequency: "less_than_weekly" }, resolutions: {} }));
  });
  it("shows ambiguous evidence without inventing a value", () => {
    render(<ConfirmationCard proposal={{ ...proposal, update: { ...proposal.update, fields: { fish_frequency: ambiguous } }, quotes: { fish_frequency: "不怎么吃鱼" }, conflicts: {} }} config={config} disabled={false} onConfirm={vi.fn()} onReject={vi.fn()}/>);
    expect(screen.getByText("还需要进一步确认")).toBeInTheDocument(); expect(screen.getByText(/不怎么吃鱼/)).toBeInTheDocument(); expect(screen.queryByText("每周 0 次")).not.toBeInTheDocument();
  });
});

describe("backend authority", () => {
  it("does not infer readiness from fields", () => {
    const session = { ...base, assessment: { ...base.assessment, status: "INCOMPLETE", next_action: { action: "STOP", reason_code: "INCOMPLETE" } } } as SessionView;
    expect(assessmentScreen(session)).toBe("incomplete");
  });
  it("renders fallback and processing as confirmation gates", () => {
    const session = { ...base, assessment: { ...base.assessment, status: "COLLECTING", next_action: { action: "CONFIRM", reason_code: "PENDING" } }, input_review: { status: "fallback" } } as SessionView;
    expect(assessmentScreen(session)).toBe("fallback");
    expect(assessmentScreen({ ...session, input_review: { ...session.input_review!, status: "processing" } })).toBe("processing");
  });
  it("rejects stale runs and mismatched server pointers", () => {
    const runs = [{ run: { id: "r" }, is_current: false, stale_reasons: ["PROFILE_CHANGED"] }] as RunView[];
    expect(currentRun(base, runs)).toBeUndefined();
    expect(currentRun({ ...base, current_run_id: "other" }, [{ ...runs[0], is_current: true }])).toBeUndefined();
    expect(currentRun(base, [{ ...runs[0], is_current: true }])?.id).toBe("r");
  });
});

describe("budget and model disclosure", () => {
  it("renders comparative and hard-limit reasons from the backend without conflating them", () => {
    const run = { id: "r", selected_product_ids: [], total_monthly_cost_cents: 0,
      exclusions: { basic: ["LOWER_OBJECTIVE_VALUE"], algae: ["HIGHER_COST_TIE_BREAK"], expensive: ["PRODUCT_EXCEEDS_MONTHLY_BUDGET"] } } as unknown as RecommendationRun;
    const configuration = { ...config, catalog: { products: [
      { id: "basic", name: "基础营养（测试）" }, { id: "algae", name: "藻源（测试）" }, { id: "expensive", name: "超预算（测试）" },
    ] } } as Config;
    render(<Results run={run} session={base} config={configuration} disabled={false} onOptimize={vi.fn()} onEdit={vi.fn()} onDescribe={vi.fn()}/>);
    expect(screen.getByText("在当前限制下，包含此商品的最佳组合模拟评分较低")).toBeInTheDocument();
    expect(screen.getByText("包含此商品的最佳组合评分相同，但当前组合价格更低")).toBeInTheDocument();
    expect(screen.getByText("即使只选这一件，也会超出月度预算")).toBeInTheDocument();
    expect(screen.queryByText("加入后会超出月度预算")).not.toBeInTheDocument();
  });
  it("passes zero as an explicit budget while preserving other constraints", () => {
    const onOptimize = vi.fn(); render(<BudgetEditor constraints={{ monthly_budget_cents: null, max_products: 2, max_daily_demo_units: 3 }} disabled={false} onOptimize={onOptimize}/>);
    fireEvent.change(screen.getByLabelText("每月预算（元）"), { target: { value: "0" } }); fireEvent.click(screen.getByRole("button", { name: "重新配置组合" }));
    expect(onOptimize).toHaveBeenCalledWith({ monthly_budget_cents: 0, max_products: 2, max_daily_demo_units: 3 });
  });
  it("keeps the quick budget action a server command with full constraints", () => {
    const onOptimize = vi.fn(); render(<BudgetEditor constraints={{ monthly_budget_cents: 0, max_products: 1, max_daily_demo_units: 2 }} disabled={false} onOptimize={onOptimize}/>);
    fireEvent.click(screen.getByRole("button", { name: /控制在 ¥200/ }));
    expect(onOptimize).toHaveBeenCalledWith({ monthly_budget_cents: 20000, max_products: 1, max_daily_demo_units: 2 });
  });
  it("rejects negative or fractional-cent budgets", () => {
    render(<BudgetEditor constraints={{ max_products: 4 }} disabled={false} onOptimize={vi.fn()}/>);
    for (const value of ["-1", "2.999", "abc"]) { fireEvent.change(screen.getByLabelText("每月预算（元）"), { target: { value } }); expect(screen.getByRole("button", { name: "重新配置组合" })).toBeDisabled(); }
  });
  it("discloses external model processing visibly in real mode", () => {
    render(<DataNotice health={{ language_provider: "openai" } as Health}/>);
    expect(screen.getByText(/AI 数据提示/)).toBeVisible(); expect(screen.getByText(/真实医疗报告/)).toBeVisible(); expect(screen.queryByText(/不调用外部模型/)).not.toBeInTheDocument();
  });
  it("labels mock limitations without pretending arbitrary language support", () => {
    render(<DataNotice health={{ language_provider: "mock" } as Health}/>);
    expect(screen.getByText(/仅支持下方预设示例/)).toBeVisible();
  });
});
