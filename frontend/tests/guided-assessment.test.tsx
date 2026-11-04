import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GuidedAssessment } from "@/components/guided-assessment";
import { StandardQuestionnaire, type AnswerNavigation } from "@/components/standard-questionnaire";
import type { Health, SessionView } from "@/lib/types";
import type { Wellness, WellnessQuestion, WellnessValue } from "@/lib/wellness";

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
  function correctionHarness(saveFails = false, withHistory = false) {
    const p = props();
    const initial = makeSurvey({ questions: [age, diet, fruit], answers: { age: 26, diet_habit: "plant" }, next_question_id: "fruit" });
    const saved = vi.fn();
    function Harness() {
      const [session, setSession] = React.useState(makeSession(initial));
      async function save(q: WellnessQuestion, value: WellnessValue, survey: Wellness) {
        saved(q.id, value);
        if (saveFails) return undefined;
        const fresh = makeSession({ ...survey, revision: survey.revision + 1, answers: { ...survey.answers, [q.id]: value } });
        setSession(fresh);
        return fresh;
      }
      return <StandardQuestionnaire session={session} disabled={false} onAnswer={save} onFinish={p.onFinish}
        conversation={(question, survey, onAnswer, saving, navigation) => <GuidedAssessment {...p} session={session} question={question} survey={survey} onAnswer={onAnswer} disabled={saving} navigation={navigation}
          conversation={withHistory ? { ...p.conversation, turns: [{ ...p.conversation.turns[0], prompt: diet.text, text: "偏素食", questionId: diet.id }] } : undefined}/>}/>;
    }
    render(<Harness/>);
    return saved;
  }
  it("edits the previous answer with a choice, cancels or saves, then resumes the unanswered question", async () => {
    const saved = correctionHarness();
    fireEvent.click(screen.getByRole("button", { name: "修改上一题" }));
    fireEvent.click(screen.getByRole("button", { name: "什么都吃" }));
    expect(saved).not.toHaveBeenCalled();
    expect(screen.getByText(/之前记录的是「偏素食」/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "保留原回答" }));
    expect(screen.getByRole("group", { name: fruit.text })).toBeVisible();
    expect(saved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "修改上一题" }));
    fireEvent.click(screen.getByRole("button", { name: "什么都吃" }));
    fireEvent.click(screen.getByRole("button", { name: "使用新回答" }));
    await waitFor(() => expect(screen.getByRole("group", { name: fruit.text })).toBeVisible());
    expect(saved).toHaveBeenCalledExactlyOnceWith("diet_habit", "balanced");
  });
  it("keeps a failed edit pending without pretending to save or moving forward", async () => {
    const saved = correctionHarness(true);
    fireEvent.click(screen.getByRole("button", { name: "修改上一题" }));
    fireEvent.click(screen.getByRole("button", { name: "什么都吃" }));
    fireEvent.click(screen.getByRole("button", { name: "使用新回答" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "使用新回答" })).toBeEnabled());
    expect(saved).toHaveBeenCalledExactlyOnceWith("diet_habit", "balanced");
    expect(screen.getByText(/之前记录的是「偏素食」/)).toBeVisible();
    expect(screen.queryByRole("group", { name: fruit.text })).not.toBeInTheDocument();
  });
  it("can edit actual saved exchanges and use the server answer list when chat history is unavailable", () => {
    correctionHarness(false, true);
    fireEvent.click(screen.getByRole("button", { name: `修改回答：${diet.text}` }));
    expect(screen.getByRole("group", { name: diet.text })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "继续未答问题" }));
    fireEvent.click(screen.getByRole("button", { name: "修改已答内容" }));
    fireEvent.click(within(screen.getByLabelText("已保存的回答")).getByRole("button", { name: /你目前多少周岁/ }));
    expect(screen.getByText(/当前记录：26 岁/)).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveAttribute("placeholder", expect.stringContaining("输入数字"));
  });
  it("restores an old-answer proposal or clarification at its target instead of the next unanswered question", () => {
    const p = props();
    const survey = makeSurvey({ questions: [diet, fruit], answers: { diet_habit: "plant" }, next_question_id: "fruit" });
    const shared = { disabled: false, onAnswer: vi.fn(), onFinish: p.onFinish };
    const renderConversation = (question: WellnessQuestion | undefined, survey: Wellness, onAnswer: (v: WellnessValue) => Promise<SessionView | undefined>, saving: boolean, navigation: AnswerNavigation) => <GuidedAssessment {...p} question={question} survey={survey} onAnswer={onAnswer} disabled={saving} navigation={navigation}/>;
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
