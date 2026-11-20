import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GuidedAssessment } from "@/components/guided-assessment";
import type { Health, SessionView } from "@/lib/types";
import type { Intake, Wellness, WellnessQuestion } from "@/lib/wellness";

const q = (id: string, text: string, options: Record<string, string>, kind: WellnessQuestion["kind"] = "multi") => ({ id, stage: "health", text, kind, options });
const health = [
  q("medical_conditions", "目前有哪些已知健康状况？", { a: "血压偏高", none: "以上均无" }),
  q("medications", "目前正在使用哪些类别的药物？", { b: "降血压药", none: "以上均无" }),
];
const intake = (patch: Partial<Intake> = {}): Intake => ({
  groups: [{ id: "health", label: "健康与在用", total: 2, answered: 0, question_ids: health.map(x => x.id) }],
  primary_total: 2, primary_answered: 0, primary_complete: false, remaining: 2,
  batch: { kind: "group", phase: "primary", group: "health", label: "健康与在用", prompt: "最后确认几项和安全有关的情况：", anchor_id: "medical_conditions", questions: health.map(x => ({ ...x, primary: true, retry: x.id === "medications" })), optional: [] },
  ...patch,
});
const survey = (patch: Partial<Wellness> = {}) => ({ schema_version: "1.1.0", revision: 3, stages: { health: "身体状况" }, questions: health, answers: {}, next_question_id: "medical_conditions", complete: false, intake: intake(), ...patch } as Wellness);
const session = (runId: string | null = null) => ({ assessment: { session_id: "g", profile: { version: 1, fields: {} } }, current_run_id: runId } as unknown as SessionView);
const props = () => ({
  question: health[0], survey: survey(), session: session(), health: { language_provider: "openai" } as Health,
  text: "", disabled: false, thinking: false, onText: vi.fn(), onSend: vi.fn(), onAccept: vi.fn(), onKeep: vi.fn(),
  onAnswer: vi.fn().mockResolvedValue(undefined), onFinish: vi.fn(), onAnswerMany: vi.fn(),
});

describe("grouped intake in the Advisor chat", () => {
  it("asks the group together, marks repeats and answers 'none' for all of them", () => {
    const p = props();
    render(<GuidedAssessment {...p}/>);
    // The checklist previews the answers; the full options stay folded until asked for.
    fireEvent.click(screen.getByRole("button", { name: /看看选项/ }));
    expect(screen.getByRole("button", { name: "收起选项" })).toBeVisible();
    // Each question appears in the round checklist and in the options panel.
    for (const item of health) expect(screen.getAllByText(item.text).length).toBeGreaterThan(0);
    const checklist = screen.getByRole("list", { name: "这一轮想了解的" });
    expect(checklist.querySelectorAll("li")).toHaveLength(health.length);
    expect(screen.getByText("再确认")).toBeVisible();
    // An option chip writes into the message box; the user can add words before sending.
    fireEvent.click(screen.getByRole("button", { name: "血压偏高" }));
    expect(p.onText).toHaveBeenCalledWith("目前有哪些已知健康状况？：血压偏高");
    expect(screen.queryByRole("group", { name: health[0].text })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "以上都没有" }));
    expect(p.onAnswerMany).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: "medications" })]), ["none"]);
    expect(screen.getByText("首要信息 0 / 2")).toBeInTheDocument();
  });
  it("offers the first pack once the key questions are in", () => {
    const p = props();
    render(<GuidedAssessment {...p} survey={survey({ answers: { medical_conditions: ["none"], medications: ["none"] }, intake: intake({ primary_answered: 2, primary_complete: true, batch: null }) })}/>);
    fireEvent.click(screen.getAllByRole("button", { name: "生成我的营养包" })[0]);
    expect(p.onFinish).toHaveBeenCalled();
  });
  it("opens with one typed greeting and nothing else, like the start of a chat", () => {
    const p = props();
    const opening = intake({ batch: { kind: "opening", phase: "primary", group: "health", label: "健康与在用", prompt: "先用一两句话介绍一下自己：", topics: ["年龄", "平时怎么吃"], example: "例如：我 28 岁……", anchor_id: "medical_conditions", questions: health.map(x => ({ ...x, primary: true, retry: false })), optional: [] } });
    const { container } = render(<GuidedAssessment {...p} survey={survey({ intake: opening })}/>);
    expect(screen.getByLabelText(/^你好，我是 ABL Advisor。先用一两句话介绍一下自己吧/)).toBeInTheDocument();
    // No checklist of topics, no questions, no progress track or side panel yet.
    expect(screen.queryByText("平时怎么吃")).not.toBeInTheDocument();
    expect(screen.queryByText(health[0].text)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "以上都没有" })).not.toBeInTheDocument();
    expect(container.querySelector(".stage-track")).toBeNull();
    expect(container.querySelector(".pack-progress")).toBeNull();
    expect(screen.getByPlaceholderText(/比如：我28岁女生/)).toBeInTheDocument();
  });
  it("lists every conflicting answer and sends the per-item choice once", () => {
    const p = { ...props(), onResolve: vi.fn() };
    const conflicted = { ...session(), advisor_reply: { id: "r1", kind: "profile", message: "", context_fingerprint: "x", wellness_question_id: "medical_conditions", proposed_wellness_value: ["a"], wellness_conflicts: [
      { question_id: "medical_conditions", value: ["a"], previous: ["none"] },
      { question_id: "medications", value: ["b"], previous: ["none"] },
    ] } } as unknown as SessionView;
    render(<GuidedAssessment {...p} session={conflicted} survey={survey({ answers: { medical_conditions: ["none"], medications: ["none"] }, intake: intake({ primary_answered: 2, primary_complete: true }) })}/>);
    // The first pack waits until the differences are settled.
    // Generating waits for the choice: no generate button is offered meanwhile.
    expect(screen.queryByRole("button", { name: "生成我的营养包" })).not.toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "确认" });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "用新的：血压偏高" }));
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getAllByRole("button", { name: "保留：以上均无" })[1]);
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(p.onResolve).toHaveBeenCalledWith(["medical_conditions"]);
  });
  it("shows optional topics only after the first pack and opens hints the user asked about", () => {
    const p = { ...props(), onTopic: vi.fn() };
    const refine = { prompt: "想让营养包更贴合你？", active: null, topics: [
      { id: "budget", kind: "advisor" as const, label: "预算有点高？", hint: "帮你做减法", prompt: "说说预算", total: 0, remaining: 0 },
      { id: "diet", kind: "questions" as const, label: "饮食细节", hint: "肉蛋奶", prompt: "说说吃什么", total: 4, remaining: 4 },
    ] };
    const done = survey({ answers: { medical_conditions: ["none"], medications: ["none"] }, intake: intake({ primary_answered: 2, primary_complete: true, batch: null, refine }) });
    const { unmount } = render(<GuidedAssessment {...p} survey={done}/>);
    // Before the pack: only the way to build it, no more questions or topics.
    expect(screen.queryByText("饮食细节")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("问问方案，或者说说预算、正在吃的补剂…")).toBeInTheDocument();
    unmount();
    render(<GuidedAssessment {...p} survey={done} session={session("run-1")}/>);
    fireEvent.click(screen.getByRole("button", { name: /预算有点高？/ }));
    expect(p.onTopic).toHaveBeenCalledWith("budget");
    expect(screen.getByRole("button", { name: /饮食细节/ })).toBeVisible();
  });
  it("offers next steps after the pack and sends the chosen one as a message", () => {
    const p = { ...props(), onAsk: vi.fn() };
    const done = survey({ answers: { medical_conditions: ["none"], medications: ["none"] }, intake: intake({ primary_answered: 2, primary_complete: true, batch: null }) });
    const { unmount } = render(<GuidedAssessment {...p} survey={done}/>);
    expect(screen.queryByRole("group", { name: "接下来想做什么？" })).not.toBeInTheDocument();
    unmount();
    render(<GuidedAssessment {...p} survey={done} session={session("run-1")}/>);
    fireEvent.click(screen.getByRole("button", { name: "解释我的评分" }));
    expect(p.onAsk).toHaveBeenCalledWith("我的生活习惯演示分是怎么算的？哪一项最低，怎么提高？");
    expect(screen.getByRole("button", { name: "为什么推荐这些" })).toBeInTheDocument();
  });
  it("opens the answer hint of a question the user just asked about", () => {
    const p = props();
    const asked = intake({ batch: { kind: "group", phase: "primary", group: "health", label: "健康与在用", prompt: "最后确认几项：", anchor_id: "medical_conditions", questions: health.map(x => ({ ...x, primary: true, retry: false, asked_about: x.id === "medical_conditions" })), optional: [] } });
    render(<GuidedAssessment {...p} survey={survey({ intake: asked })}/>);
    expect(screen.getByRole("button", { name: "血压偏高" })).toBeVisible();
    expect(screen.getByRole("button", { name: "降血压药" })).toBeVisible();
  });
  it("shows a pending choice and blocks sending even while a single question is asked", () => {
    const p = { ...props(), onResolve: vi.fn() };
    const single = intake({ batch: { kind: "single", phase: "primary", group: "health", label: "健康与在用", prompt: "这一项还不太明确：", anchor_id: "medications", questions: [{ ...health[1], primary: true, retry: true }], optional: [] } });
    const conflicted = { ...session(), advisor_reply: { id: "r2", kind: "profile", message: "", context_fingerprint: "x", wellness_question_id: "medical_conditions", proposed_wellness_value: ["a"], wellness_conflicts: [
      { question_id: "medical_conditions", value: ["a"], previous: ["none"] },
    ] } } as unknown as SessionView;
    render(<GuidedAssessment {...p} question={health[1]} session={conflicted} survey={survey({ answers: { medical_conditions: ["none"] }, intake: single })}/>);
    expect(screen.getByRole("button", { name: "用新的：血压偏高" })).toBeVisible();
    expect(screen.getByPlaceholderText("请先选择使用新回答或保留原回答。")).toBeDisabled();
  });
  it("toggles chip words in the message text", async () => {
    const { toggleToken } = await import("@/lib/wellness");
    expect(toggleToken("", "过敏：花生")).toBe("过敏：花生");
    expect(toggleToken("我30岁", "过敏：花生")).toBe("我30岁，过敏：花生");
    expect(toggleToken("我30岁，过敏：花生", "过敏：花生")).toBe("我30岁");
  });
  it("keeps the options behind one link when nothing needs a second try", () => {
    const p = props();
    const calm = intake({ batch: { kind: "group", phase: "primary", group: "health", label: "健康与在用", prompt: "最后确认几项：", anchor_id: "medical_conditions", questions: health.map(x => ({ ...x, primary: true, retry: false })), optional: [] } });
    render(<GuidedAssessment {...p} survey={survey({ intake: calm })}/>);
    expect(screen.queryByRole("button", { name: "血压偏高" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "不知道怎么答？看看选项" }));
    expect(screen.getByRole("button", { name: "血压偏高" })).toBeVisible();
  });
  it("offers undo after a direct update and a fresh start when it looks like someone else", () => {
    const p = { ...props(), onUndo: vi.fn(), onNewAssessment: vi.fn() };
    const changed = { ...session(), advisor_reply: { id: "r3", kind: "profile", message: "", context_fingerprint: "x", wellness_conflicts: [], wellness_changes: [
      { question_id: "medical_conditions", value: ["a"], previous: ["none"] },
    ], intake_outcome: { new_person: true } } } as unknown as SessionView;
    render(<GuidedAssessment {...p} session={changed} survey={survey({ answers: { medical_conditions: ["a"] } })}/>);
    fireEvent.click(screen.getByRole("button", { name: "撤销" }));
    expect(p.onUndo).toHaveBeenCalled();
    expect(p.onNewAssessment).not.toHaveBeenCalled();
  });
  it("lets a single-choice chip replace the earlier pick and tidies punctuation", async () => {
    const { toggleToken } = await import("@/lib/wellness");
    expect(toggleToken("蔬果：有时有", "蔬果：经常有", true)).toBe("蔬果：经常有");
    expect(toggleToken("蔬果：有时有", "过敏：花生", true)).toBe("蔬果：有时有，过敏：花生");
    expect(toggleToken("备孕计划：是。", "饮食：均衡")).toBe("备孕计划：是，饮食：均衡");
  });
  it("asks one question when it looks like another person", () => {
    const p = { ...props(), onResolve: vi.fn(), onNewAssessment: vi.fn() };
    const other = { ...session(), advisor_reply: { id: "r4", kind: "profile", message: "", context_fingerprint: "x", wellness_question_id: "medical_conditions", proposed_wellness_value: ["a"], wellness_conflicts: [
      { question_id: "medical_conditions", value: ["a"], previous: ["none"] },
      { question_id: "medications", value: ["b"], previous: ["none"] },
    ], wellness_changes: [], intake_outcome: { new_person: true } } } as unknown as SessionView;
    render(<GuidedAssessment {...p} session={other} survey={survey({ answers: { medical_conditions: ["none"], medications: ["none"] } })}/>);
    // No item-by-item card: three clear answers instead.
    expect(screen.queryByRole("button", { name: "用新的：血压偏高" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "就是我，改成这次说的" }));
    expect(p.onResolve).toHaveBeenCalledWith(["medical_conditions", "medications"]);
    fireEvent.click(screen.getByRole("button", { name: "就是我，保留原来的信息" }));
    expect(p.onResolve).toHaveBeenLastCalledWith([]);
    fireEvent.click(screen.getByRole("button", { name: "是另一位用户，开始新的评估" }));
    expect(p.onNewAssessment).toHaveBeenCalled();
  });
  it("asks the round's questions when the last answer came from the questionnaire", () => {
    // No Advisor reply for this round (e.g. answered in the form, then switched to chat).
    const { rerender } = render(<GuidedAssessment {...props()}/>);
    expect(screen.getByText(/^最后确认几项和安全有关的情况：目前有哪些已知健康状况/)).toBeInTheDocument();
    // An Advisor reply already asked them: no second question.
    const replied = { ...session(), advisor_reply: { id: "r9", kind: "profile", message: "好的，下面问问健康状况。", context_fingerprint: "x", wellness_conflicts: [], wellness_changes: [] } } as unknown as SessionView;
    rerender(<GuidedAssessment {...props()} session={replied}/>);
    expect(screen.queryByText(/^最后确认几项和安全有关的情况：目前有哪些已知健康状况/)).not.toBeInTheDocument();
  });
  it("goes back to the round's questions after answering a side question", () => {
    const answered = { ...session(), advisor_reply: { id: "a1", kind: "answer", message: "床垫太软可能影响睡眠……", context_fingerprint: "x", wellness_conflicts: [], wellness_changes: [] } } as unknown as SessionView;
    render(<GuidedAssessment {...props()} session={answered}/>);
    expect(screen.getByLabelText(/^回到刚才的问题：目前有哪些已知健康状况？/)).toBeInTheDocument();
  });
  it("does not repeat the questions an intake reply already asked", () => {
    const asked = { ...session(), advisor_reply: { id: "a2", kind: "profile", message: "好的", context_fingerprint: "x", wellness_conflicts: [], wellness_changes: [], intake_outcome: { recorded: [] } } } as unknown as SessionView;
    render(<GuidedAssessment {...props()} session={asked}/>);
    expect(screen.queryByLabelText(/回到刚才的问题/)).not.toBeInTheDocument();
  });
  it("shows the options of a question asked again after the pack", () => {
    const p = props();
    const again = { ...health[1], primary: false, retry: true };
    const ready = intake({ primary_complete: true, pack_built: true, batch: { kind: "free", phase: "more", group: null, label: "", prompt: "", anchor_id: "medications", questions: [again], optional: [] } } as never);
    render(<GuidedAssessment {...p} survey={survey({ answers: { medical_conditions: ["none"] }, intake: ready })}/>);
    // The checklist names it with an answer hint; the full options are one tap away.
    expect(screen.getByRole("list", { name: "这一轮想了解的" })).toHaveTextContent("降血压药");
    expect(screen.getByRole("button", { name: /看看选项/ })).toBeInTheDocument();
  });
  it("lists what was just noted and what is still open, and offers missing items above the input", () => {
    const p = props();
    const missed = intake({ batch: { kind: "group", phase: "primary", group: "health", label: "健康与在用", prompt: "最后确认几项：", anchor_id: "medications", questions: [{ ...health[1], primary: true, missed: true, short: "用药" }], optional: [] } as never });
    const replied = { ...session(), advisor_reply: { id: "r7", kind: "profile", message: "好的", context_fingerprint: "x", wellness_conflicts: [], wellness_changes: [], intake_outcome: { recorded: [{ item: "健康状况", value: "以上均无" }] } } } as unknown as SessionView;
    const conversation = { sessionId: "g", origin: "new", turns: [{ id: "t1", text: "没有健康问题", kind: "message" }] } as never;
    render(<GuidedAssessment {...p} session={replied} conversation={conversation} survey={survey({ answers: { medical_conditions: ["none"] }, intake: missed })}/>);
    const checklist = screen.getByRole("list", { name: "这一轮想了解的" });
    expect(checklist).toHaveTextContent("健康状况 · 以上均无");
    expect(checklist).toHaveTextContent("用药");
    fireEvent.click(screen.getByRole("button", { name: "用药" }));
    expect(p.onText).toHaveBeenCalledWith("用药：");
  });
  it("hides the pack button while the user still has to choose", () => {
    const p = { ...props(), onResolve: vi.fn(), onNewAssessment: vi.fn() };
    const ready = intake({ primary_complete: true, pack_built: true, batch: { kind: "free", phase: "more", group: null, label: "", prompt: "", anchor_id: "medical_conditions", questions: [], optional: [] } } as never);
    const answers = { medical_conditions: ["none"], medications: ["none"] };
    const other = { ...session(), advisor_reply: { id: "r5", kind: "profile", message: "", context_fingerprint: "x", wellness_conflicts: [
      { question_id: "medical_conditions", value: ["a"], previous: ["none"] },
    ], wellness_changes: [], intake_outcome: { new_person: true } } } as unknown as SessionView;
    const { rerender } = render(<GuidedAssessment {...p} session={other} survey={survey({ answers, intake: ready })}/>);
    expect(screen.queryByRole("button", { name: /更新我的营养包/ })).not.toBeInTheDocument();
    rerender(<GuidedAssessment {...p} session={session()} survey={survey({ answers, intake: ready })}/>);
    expect(screen.getByRole("button", { name: /更新我的营养包/ })).toBeInTheDocument();
  });
  it("keeps quantities and added products in the cart summary", async () => {
    const { cartSummary } = await import("@/lib/cart");
    const run = { id: "r", daily_plan: { days: 30, lines: [{ sku_id: "a", name: "基础", form: "tablet", units_per_day: 2, period_cost_cents: 9000, total_units: 60, explanations: [] }] } } as never;
    const summary = cartSummary(run, { skipped: [], days: 30, qty: { a: 2 }, added: [{ sku_id: "b", name: "镁", form: "capsule", units_per_day: 2, monthly_cents: 6900 }] });
    expect(summary.lines.map(l => [l.line.sku_id, l.qty, l.added, l.costCents])).toEqual([["a", 2, false, 18000], ["b", 1, true, 6900]]);
    expect(summary.totalCents).toBe(24900);
  });
});
