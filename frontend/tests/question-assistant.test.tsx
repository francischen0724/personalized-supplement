import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuestionAssistant } from "@/components/question-assistant";
import type { Health, SessionView } from "@/lib/types";
import type { WellnessQuestion } from "@/lib/wellness";

const question: WellnessQuestion = { id: "height", text: "你的身高？", kind: "number", stage: "basic", unit: "cm", options: {} };
const props = () => ({ question, session: {} as SessionView, health: { language_provider: "openai" } as Health, text: "大概175", disabled: false, thinking: false, onText: vi.fn(), onSend: vi.fn(), onAccept: vi.fn(), onKeep: vi.fn() });

describe("current-question assistant", () => {
  it("renders only real current-question exchanges and incremental output", () => {
    const p = props();
    const { rerender } = render(<QuestionAssistant {...p} conversation={{ sessionId: "s", origin: "new", turns: [
      { id: "1", kind: "message", prompt: question.text, text: "单位是什么？", profileVersion: 0, sourceReplyId: "r", reply: { id: "r", text: "占位回复" } },
      { id: "2", kind: "message", prompt: "年龄？", text: "不要放到身高题下", profileVersion: 0 },
    ] }} live={{ replyId: "r", text: "请用" }}/>);
    expect(screen.getByText("请用")).toBeInTheDocument();
    expect(screen.queryByText("占位回复")).not.toBeInTheDocument();
    expect(screen.queryByText("不要放到身高题下")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "发送给 Advisor" }));
    expect(p.onSend).toHaveBeenCalledTimes(1);
    rerender(<QuestionAssistant {...p} disabled/>);
    expect(screen.getByRole("textbox")).toBeDisabled();
  });
  it("requires an explicit choice when a previous answer conflicts", () => {
    const p = props();
    const session = { advisor_reply: { wellness_question_id: "height", proposed_wellness_value: 180, message: "使用新的身高？" } } as SessionView;
    render(<QuestionAssistant {...p} session={session}/>);
    expect(p.onAccept).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "保留原回答" }));
    expect(p.onKeep).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "使用新回答" }));
    expect(p.onAccept).toHaveBeenCalledWith(180);
  });
});
