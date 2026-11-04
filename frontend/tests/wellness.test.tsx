import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StandardQuestionnaire } from "@/components/standard-questionnaire";
import { NutritionReport } from "@/components/nutrition-report";
import { toggleChoice, type Wellness } from "@/lib/wellness";
import type { Config, SessionView } from "@/lib/types";

const questions: Wellness["questions"] = [
  { id: "age", stage: "basic", text: "你目前多少周岁？", kind: "number", options: {}, minimum: 0, maximum: 120, step: 1, unit: "岁" },
  { id: "pregnancy", stage: "basic", text: "目前是否处于孕期或哺乳期？", kind: "single", options: { none: "均无", pregnant: "孕期" } },
  { id: "goals", stage: "goals", text: "选择本次目标", kind: "multi", maximum_items: 4, options: { sleep: "睡眠", energy: "精力", skin: "皮肤", eye: "眼睛", brain: "脑力" } },
];
const survey: Wellness = {
  schema_version: "1.0.0", revision: 0, stages: { basic: "基本信息", goals: "营养目标", lifestyle: "生活习惯", health: "身体状况" }, questions, answers: {}, next_question_id: "age", complete: false,
  report: { version: "demo", profile_version: 0, survey_revision: 0, schema_version: "1.0.0", run_id: null, demo_only: true, score: null, bmi: null, score_note: "生活习惯演示分", goals: [], primary_goal: null, dimensions: ["饮食", "作息", "运动", "情绪"].map((label, i) => ({ id: String(i), label, score: null, basis: "未填写" })), daily_tasks: [], goal_observations: [], concerns: [], reminders: [], diet_tips: [], routine_tips: [], answered_count: 0, question_count: 3 },
  reference_catalog: [{ id: "gaba", name: "GABA", category: "其他", status: "reference_only" }],
};
const session = (patch: Partial<Wellness> = {}) => ({ assessment: { session_id: "survey", profile: { version: 0, fields: {} }, status: "COLLECTING", next_action: { action: "ASK" } }, wellness: { ...survey, ...patch }, constraints: {}, configuration_changed: false } as unknown as SessionView);

describe("standard questionnaire interaction", () => {
  it("shows a single question without chat or a one-sentence entry", async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    render(<StandardQuestionnaire session={session()} disabled={false} onAnswer={onAnswer} onFinish={vi.fn()}/>);
    expect(screen.queryByText(questions[1].text)).not.toBeInTheDocument();
    expect(screen.queryByText(/一句话回答|已完成的交流/)).not.toBeInTheDocument();
    const input = screen.getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "26.5" } });
    expect(screen.getByRole("button", { name: "下一题" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "26" } });
    fireEvent.click(screen.getByRole("button", { name: "下一题" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(questions[0], 26, expect.objectContaining({ revision: 0 })));
  });
  it("submits single choices immediately, prevents double clicks, and preserves back answers", async () => {
    const onAnswer = vi.fn().mockResolvedValue(session({ answers: { age: 26, pregnancy: "none" }, next_question_id: "goals" }));
    const props = { disabled: false, onAnswer, onFinish: vi.fn() };
    const { rerender } = render(<StandardQuestionnaire {...props} session={session({ answers: { age: 26 }, next_question_id: "pregnancy" })}/>);
    fireEvent.click(screen.getByRole("button", { name: "均无" }));
    fireEvent.click(screen.getByRole("button", { name: "均无" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
    rerender(<StandardQuestionnaire {...props} session={session({ answers: { age: 26, pregnancy: "none" }, next_question_id: "goals" })}/>);
    fireEvent.click(screen.getByRole("button", { name: "上一题" }));
    expect(screen.getByRole("button", { name: "均无" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "67");
  });
  it("keeps a multi-choice answer until continue and enforces the goal limit", async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    render(<StandardQuestionnaire session={session({ next_question_id: "goals" })} disabled={false} onAnswer={onAnswer} onFinish={vi.fn()}/>);
    for (const name of ["睡眠", "精力", "皮肤", "眼睛", "脑力"]) fireEvent.click(screen.getByRole("button", { name }));
    expect(onAnswer).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "脑力" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "继续" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(questions[2], ["sleep", "energy", "skin", "eye"], expect.anything()));
    expect(toggleChoice(["none"], "drug")).toEqual(["drug"]);
    expect(toggleChoice(["drug"], "none")).toEqual(["none"]);
  });
});

describe("shared nutrition report", () => {
  it("does not invent missing scores or a pack, and reference details never add a product", () => {
    render(<NutritionReport session={session()} config={{ fields: { fields: [] } } as unknown as Config} disabled={false} onChat={vi.fn()} onQuestionnaire={vi.fn()} onEdit={vi.fn()} onGenerate={vi.fn()} onOptimize={vi.fn()}/>);
    expect(screen.getAllByText("尚未填写")).toHaveLength(4);
    expect(screen.getByText("方案尚未生成")).toBeInTheDocument();
    expect(screen.queryByText("已选 Demo 营养组合")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /GABA/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("未加入你的方案");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
