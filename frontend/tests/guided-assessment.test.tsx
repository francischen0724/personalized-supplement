import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GuidedAssessment } from "@/components/guided-assessment";
import { StandardQuestionnaire } from "@/components/standard-questionnaire";
import type { Health, SessionView } from "@/lib/types";
import type { Wellness, WellnessQuestion, WellnessValue } from "@/lib/wellness";
import { readConversation, saveConversation } from "@/lib/conversation";

const age: WellnessQuestion = { id: "age", stage: "basic", kind: "number", text: "你目前多少周岁？", options: {}, unit: "岁" };
const goals: WellnessQuestion = { id: "goals", stage: "goals", kind: "multi", text: "选择本次目标", options: { sleep: "睡眠", gut: "胃肠道", eye: "眼睛" }, maximum_items: 2 };
const sleep: WellnessQuestion = { id: "sleep_onset", stage: "goals", kind: "single", text: "入睡是否困难？", options: { yes: "是", no: "否" } };
const diet: WellnessQuestion = { id: "diet_habit", stage: "lifestyle", kind: "single", text: "你的日常饮食更接近哪一种？", options: { plant: "偏素食", balanced: "什么都吃" } };
const fruit: WellnessQuestion = { id: "fruit", stage: "lifestyle", kind: "single", text: "平均每天吃多少份水果？", options: { "0": "基本不吃", "1": "1 份" } };
const makeSurvey = (patch: Partial<Wellness> = {}) => ({ schema_version: "1.0.0", revision: 1, stages: { basic: "基本信息", goals: "营养目标", lifestyle: "生活习惯", health: "身体状况" }, questions: [age, goals], answers: { age: 26 }, next_question_id: "goals", complete: false, ...patch } as Wellness);
const makeSession = (survey = makeSurvey()) => ({ assessment: { session_id: "guided", profile: { version: 1, fields: {} } }, wellness: survey } as unknown as SessionView);
const props = () => ({
  question: goals, survey: makeSurvey(), session: makeSession(), health: { language_provider: "openai" } as Health,
  conversation: { sessionId: "guided", origin: "cached" as const, turns: [{ id: "1", text: "26 岁", prompt: age.text, profileVersion: 1, kind: "message" as const }] },
  text: "", disabled: false, thinking: false, onText: vi.fn(), onSend: vi.fn(), onAccept: vi.fn(), onKeep: vi.fn(), onAnswer: vi.fn().mockResolvedValue(undefined), onFinish: vi.fn(),
});

describe("guided conversation with shared questionnaire", () => {
  it("keeps edits in conversation without per-answer or previous-answer buttons", () => {
    const p = props();
    render(<GuidedAssessment {...p} text="其实我28岁了"/>);
    expect(screen.queryByRole("button", { name: /修改|上一题|已答内容/ })).not.toBeInTheDocument();
    expect(within(screen.getByLabelText("聊天记录")).getByText("26 岁")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    expect(p.onSend).toHaveBeenCalledOnce();
    expect(p.onAnswer).not.toHaveBeenCalled();
  });
  it("lets the user rephrase after a failed extraction without allowing unprocessed choices", () => {
    const p = props();
    const session = { ...p.session, input_review: { status: "fallback", call_id: "failed" } } as SessionView;
    render(<GuidedAssessment {...p} session={session} recovery={<p>这次回答还没有保存。</p>} text="我想把年龄改成28岁"/>);
    expect(screen.getByRole("textbox")).toBeEnabled();
    expect(screen.queryByRole("group", { name: goals.text })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    expect(p.onSend).toHaveBeenCalledOnce();
  });
  it("restores an old-answer proposal or clarification at its target instead of the next unanswered question", () => {
    const p = props();
    const survey = makeSurvey({ questions: [diet, fruit], answers: { diet_habit: "plant" }, next_question_id: "fruit" });
    const shared = { disabled: false, onAnswer: vi.fn(), onFinish: p.onFinish };
    const renderConversation = (question: WellnessQuestion | undefined, survey: Wellness, onAnswer: (v: WellnessValue) => Promise<SessionView | undefined>, saving: boolean) => <GuidedAssessment {...p} question={question} survey={survey} onAnswer={onAnswer} disabled={saving}/>;
    const session = { ...makeSession(survey), advisor_reply: { kind: "clarification", can_stream: false, wellness_question_id: diet.id, proposed_wellness_value: "balanced" } } as SessionView;
    const { rerender } = render(<StandardQuestionnaire {...shared} session={session} conversation={renderConversation}/>);
    expect(screen.getByRole("group", { name: diet.text })).toBeVisible();
    rerender(<StandardQuestionnaire {...shared} session={{ ...session, advisor_reply: { ...session.advisor_reply!, proposed_wellness_value: null } }} conversation={renderConversation}/>);
    expect(screen.getByRole("group", { name: diet.text })).toBeVisible();
    expect(screen.queryByRole("group", { name: fruit.text })).not.toBeInTheDocument();
  });
  it("shows actual exchanges and inline options instead of a single-question form", async () => {
    const p = props();
    render(<GuidedAssessment {...p} question={sleep}/>);
    expect(within(screen.getByLabelText("聊天记录")).getByText("26 岁")).toBeVisible();
    expect(screen.queryByText(/查看本页已完成的交流/)).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeEnabled();
    fireEvent.click(within(screen.getByRole("group", { name: sleep.text })).getByRole("button", { name: "否" }));
    await waitFor(() => expect(p.onAnswer).toHaveBeenCalledWith("no"));
    expect(p.onSend).not.toHaveBeenCalled();
  });
  it("uses shared multi-selection constraints and submits the whole selected answer", () => {
    const p = props();
    render(<GuidedAssessment {...p}/>);
    expect(screen.getByRole("button", { name: "发送选择" })).toBeDisabled();
    for (const name of ["睡眠", "胃肠道", "眼睛"]) fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.getByRole("button", { name: "眼睛" })).toHaveAttribute("aria-pressed", "false");
    expect(p.onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "发送选择" }));
    expect(p.onAnswer).toHaveBeenCalledWith(["sleep", "gut"]);
  });
  it("renders stream deltas in the same exchange without repeating the current question", () => {
    const p = props();
    const conversation = { ...p.conversation, turns: [...p.conversation.turns, { id: "2", text: "这里是什么意思？", prompt: goals.text, profileVersion: 1, sourceReplyId: "r", reply: { id: "r", text: "占位回答" } }] };
    const { rerender } = render(<GuidedAssessment {...p} conversation={conversation} live={{ replyId: "r", text: "这道题" }}/>);
    expect(screen.getByText("这道题")).toHaveAttribute("data-streaming", "true");
    expect(screen.queryByText("占位回答")).not.toBeInTheDocument();
    expect(screen.getAllByText(goals.text)).toHaveLength(1);
    rerender(<GuidedAssessment {...p} conversation={conversation} live={{ replyId: "r", text: "这道题可以选择两个目标。" }}/>);
    expect(screen.getByText("这道题可以选择两个目标。")).toBeVisible();
    expect(screen.getByRole("button", { name: "睡眠" })).toBeVisible();
  });
  it("waits for an explicit choice on a changed answer, without overwriting it", () => {
    const p = props();
    const session = { ...p.session, advisor_reply: { wellness_question_id: "age", proposed_wellness_value: 27 } } as SessionView;
    render(<GuidedAssessment {...p} question={age} session={session}/>);
    expect(screen.getByRole("textbox")).toBeDisabled();
    expect(screen.getByText(/之前记录的是「26 岁」/)).toBeVisible();
    expect(p.onAccept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "保留原回答" }));
    expect(p.onKeep).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "使用新回答" }));
    expect(p.onAccept).toHaveBeenCalledWith(27);
    expect(p.survey.answers.age).toBe(26);
  });
  it("repeats the unanswered question after a saved correction, including restored history", () => {
    const p = props();
    const message = "已把「你目前多少周岁？」从「26岁」改为「30岁」。";
    const turn = { id: "edit", text: "我其实30岁了", prompt: goals.text, questionId: age.id, profileVersion: 2, sourceReplyId: "edit-reply", reply: { id: "edit-reply", text: message } };
    const conversation = { ...p.conversation, turns: [...p.conversation.turns, turn] };
    const session = { ...p.session, advisor_reply: { id: "edit-reply", kind: "profile", wellness_question_id: age.id } } as SessionView;
    render(<GuidedAssessment {...p} conversation={conversation} session={session}/>);
    const current = screen.getByRole("region", { name: "当前对话" });
    const question = within(current).getByRole("heading", { name: goals.text });
    const options = within(current).getByRole("group", { name: goals.text });
    expect(screen.getByText(message).compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(question.compareDocumentPosition(options) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("keeps the resumed question between the correction and the subsequent answer after refresh", () => {
    const p = props();
    const correction = { id: "edit", text: "我其实30岁了", prompt: goals.text, resumePrompt: true, profileVersion: 2, reply: { id: "edit-reply", text: "年龄已改为30岁。" } };
    const conversation = { ...p.conversation, turns: [...p.conversation.turns, correction] };
    const { rerender } = render(<GuidedAssessment {...p} conversation={conversation}/>);
    expect(within(screen.getByRole("region", { name: "当前对话" })).getByRole("heading", { name: goals.text })).toBeVisible();
    saveConversation({ ...conversation, turns: [...conversation.turns, { id: "answer", prompt: goals.text, text: "睡眠", questionId: goals.id, profileVersion: 3 }] });
    rerender(<GuidedAssessment {...p} question={sleep} conversation={readConversation("guided")}/>);
    const history = screen.getByLabelText("聊天记录");
    const resumed = within(history).getAllByText(goals.text).at(-1)!;
    expect(within(history).getAllByText(goals.text)).toHaveLength(2);
    expect(screen.getByText("年龄已改为30岁。").compareDocumentPosition(resumed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(resumed.compareDocumentPosition(within(history).getByText("睡眠")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("switches presentations at the same cursor, then uses the next backend branch", async () => {
    const p = props();
    const next = makeSurvey({ questions: [age, goals, sleep], answers: { age: 26, goals: ["sleep"] }, revision: 2, next_question_id: sleep.id });
    const onAnswer = vi.fn().mockResolvedValue(makeSession(next));
    const shared = { session: p.session, disabled: false, onAnswer, onFinish: p.onFinish };
    const conversation = (question: WellnessQuestion | undefined, survey: Wellness, onAnswer: (value: WellnessValue) => Promise<SessionView | undefined>, saving: boolean) => <GuidedAssessment {...p} question={question} survey={survey} onAnswer={onAnswer} disabled={saving}/>;
    const { rerender } = render(<StandardQuestionnaire {...shared}/>);
    fireEvent.click(screen.getByRole("button", { name: "上一题" }));
    rerender(<StandardQuestionnaire {...shared} conversation={conversation}/>);
    expect(within(screen.getByRole("region", { name: "当前对话" })).getByRole("heading", { name: age.text })).toBeVisible();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    rerender(<StandardQuestionnaire {...shared} session={makeSession(next)} conversation={conversation} advanceKey={1}/>);
    expect(screen.getByRole("group", { name: sleep.text })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "否" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(sleep, "no", next));
    rerender(<StandardQuestionnaire {...shared} session={makeSession(next)} advanceKey={1}/>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(sleep.text);
    expect(screen.getByRole("progressbar")).toBeVisible();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
  it("offers the shared report only after the backend has no remaining question", () => {
    const p = props();
    const { rerender } = render(<GuidedAssessment {...p}/>);
    expect(screen.queryByRole("button", { name: "查看我的报告" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("个人方案侧栏")).not.toBeInTheDocument();
    rerender(<GuidedAssessment {...p} question={undefined} survey={makeSurvey({ complete: true, next_question_id: null })}/>);
    fireEvent.click(screen.getByRole("button", { name: "查看我的报告" }));
    expect(p.onFinish).toHaveBeenCalledOnce();
  });
});
