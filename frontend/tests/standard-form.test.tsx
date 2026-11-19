import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StandardQuestionnaire } from "@/components/standard-questionnaire";
import type { FormPlan, Intake, Wellness } from "@/lib/wellness";
import type { SessionView } from "@/lib/types";

const questions: Wellness["questions"] = [
  { id: "age", stage: "basic", text: "你目前多少周岁？", kind: "number", options: {}, minimum: 0, maximum: 120, step: 1, unit: "岁" },
  { id: "diet_habit", stage: "lifestyle", text: "你的日常饮食更接近哪一种？", kind: "single", options: { balanced: "荤素均衡", vegetarian: "蛋奶素食" } },
  { id: "smoking", stage: "lifestyle", text: "你吸烟吗？", kind: "single", options: { "0": "不吸烟", "1": "吸烟" } },
];
const intake = (patch: Partial<Intake> = {}): Intake => ({
  groups: [{ id: "you", label: "你和目标", total: 1, answered: 0, question_ids: ["age"] }, { id: "diet", label: "饮食", total: 1, answered: 0, question_ids: ["diet_habit"] }],
  primary_total: 2, primary_answered: 0, primary_complete: false, remaining: 2, batch: null, ...patch,
});
const plan = (patch: Partial<FormPlan> = {}): FormPlan => ({
  phase: "primary", next_question_id: "diet_habit", topic: null, order: ["age", "diet_habit", "smoking"],
  primary_ids: ["age", "diet_habit"], group_of: { age: "you", diet_habit: "diet" }, remaining: ["diet_habit", "smoking"], ...patch,
});
const survey = (patch: Partial<Wellness> = {}) => ({
  schema_version: "1.1.0", revision: 1, stages: { basic: "基本信息", lifestyle: "生活习惯" }, questions, answers: { age: 30 },
  next_question_id: "smoking", complete: false, intake: intake(), form: plan(), report: { dimensions: [] }, reference_catalog: [], ...patch,
} as unknown as Wellness);
const session = (wellness: Wellness, runId: string | null = null) => ({ assessment: { session_id: "form", profile: { version: 1, fields: {} }, status: "COLLECTING" }, wellness, current_run_id: runId, constraints: {}, configuration_changed: false } as unknown as SessionView);
const props = () => ({ disabled: false, onAnswer: vi.fn().mockResolvedValue(undefined), onFinish: vi.fn(), onTopic: vi.fn(), onDecline: vi.fn() });

describe("standard questionnaire with the intake plan", () => {
  it("asks the question the plan picks, not the next one in the question list", () => {
    render(<StandardQuestionnaire {...props()} session={session(survey())}/>);
    expect(screen.getByRole("heading", { name: questions[1].text })).toBeInTheDocument();
    // A key question cannot be skipped.
    expect(screen.queryByRole("button", { name: "不想回答，跳过这题" })).not.toBeInTheDocument();
  });

  it("lets the user skip an optional question", () => {
    const p = props();
    render(<StandardQuestionnaire {...p} session={session(survey({ form: plan({ phase: "topic", next_question_id: "smoking", topic: "routine" }) }))}/>);
    fireEvent.click(screen.getByRole("button", { name: "不想回答，跳过这题" }));
    expect(p.onDecline).toHaveBeenCalledWith(expect.objectContaining({ id: "smoking" }));
  });

  it("reaches the pack checkpoint after the key questions, with topics and the full questionnaire", () => {
    const p = props();
    const done = survey({
      answers: { age: 30, diet_habit: "balanced" },
      intake: intake({ primary_complete: true, primary_answered: 2, refine: { prompt: "", active: null, topics: [
        { id: "budget", kind: "advisor", label: "预算", hint: "", prompt: "", total: 0, remaining: 0 },
        { id: "routine", kind: "questions", label: "作息和生活习惯", hint: "", prompt: "", total: 1, remaining: 1 },
      ] } }),
      form: plan({ phase: "checkpoint", next_question_id: null, remaining: ["smoking"] }),
    });
    render(<StandardQuestionnaire {...p} session={session(done)}/>);
    expect(screen.getByRole("heading", { name: "关键信息已经齐了" })).toBeInTheDocument();
    // Offered in the checkpoint and in the side panel.
    fireEvent.click(screen.getAllByRole("button", { name: /生成我的营养包/ })[0]);
    expect(p.onFinish).toHaveBeenCalled();
    // The budget topic belongs to the cart, not the form.
    expect(screen.queryByText("预算")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /作息和生活习惯/ }));
    expect(p.onTopic).toHaveBeenCalledWith("routine");
    fireEvent.click(screen.getByRole("button", { name: /继续答完整问卷/ }));
    expect(screen.getByRole("heading", { name: questions[2].text })).toBeInTheDocument();
  });
});
