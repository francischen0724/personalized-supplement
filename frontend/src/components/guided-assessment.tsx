"use client";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { ArrowRight, Leaf, Send } from "lucide-react";
import type { SessionView } from "@/lib/types";
import { toggleChoice, wellnessAnswerLabel, type Wellness, type WellnessQuestion, type WellnessValue } from "@/lib/wellness";
import { AdvisorComposer, AdvisorHistory, AdvisorModeNotice } from "./advisor";
import { RevealedQuestion } from "./intake-message";
import type { QuestionAssistant } from "./question-assistant";

type Props = ComponentProps<typeof QuestionAssistant> & {
  survey: Wellness;
  onAnswer: (value: WellnessValue) => Promise<SessionView | undefined>;
  onFinish: () => void;
  outgoing?: { text: string; prompt?: string };
};

function Choices({ question, initial, disabled, onAnswer }: { question: WellnessQuestion; initial?: WellnessValue; disabled: boolean; onAnswer: Props["onAnswer"] }) {
  const [selected, setSelected] = useState<string[]>(Array.isArray(initial) ? initial : []);
  if (question.kind === "number") return null;
  return <>
    <div className="chat-options" role="group" aria-label={question.text}>
      {Object.entries(question.options).map(([value, label]) => <button key={value} disabled={disabled}
        aria-pressed={question.kind === "multi" ? selected.includes(value) : undefined}
        onClick={() => question.kind === "multi" ? setSelected(toggleChoice(selected, value, question.maximum_items)) : void onAnswer(value)}>{label}</button>)}
    </div>
    {question.kind === "multi" && <div className="guided-multi-submit"><span>已选 {selected.length}{question.maximum_items ? ` / ${question.maximum_items}` : ""} 项</span><button className="text-button" disabled={disabled || selected.length < (question.minimum_items ?? 1)} onClick={() => void onAnswer(selected)}>发送选择<Send size={14}/></button></div>}
  </>;
}

export function GuidedAssessment({ question: q, survey, session, health, conversation, live, outgoing, text, disabled, thinking, error, recovery, onText, onSend, onStop, onRetry, onAccept, onKeep, onAnswer, onFinish }: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const turns = conversation?.sessionId === session.assessment.session_id ? conversation.turns : [];
  const opening = conversation?.origin === "new" && !turns.length && !outgoing;
  const proposal = session.advisor_reply?.wellness_question_id === q?.id ? session.advisor_reply?.proposed_wellness_value : null;
  const proposedValue = proposal;
  const blocked = session.configuration_changed ? "配置已变化，请开始新的评估。" : session.input_review?.status === "processing" ? "正在整理回答，请稍候。" : proposedValue != null ? "请先选择使用新回答或保留原回答。" : !q ? "评估已完成，查看报告后可以继续聊方案。" : undefined;
  const editing = q && q.id in survey.answers;
  const lastTurn = turns.at(-1);
  // Older cached turns lack resumePrompt, but retain the corrected question ID.
  const resumePrompt = lastTurn?.resumePrompt || (lastTurn?.questionId && lastTurn.questionId !== q?.id)
    || (lastTurn?.sourceReplyId === session.advisor_reply?.id && session.advisor_reply?.kind === "profile" && session.advisor_reply.wellness_question_id !== q?.id);
  const promptInHistory = q && !(q.id in survey.answers) && lastTurn?.prompt === q.text && !resumePrompt;

  useEffect(() => {
    following.current = true;
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [q?.id, turns.length, outgoing?.text]);
  useEffect(() => {
    if (!content.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (following.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
    });
    observer.observe(content.current);
    return () => observer.disconnect();
  }, []);

  return <div className="advisor-layout chat-layout assessment-only guided-assessment"><section className="advisor-conversation" aria-label="Advisor 对话">
    <nav className="guided-stages" aria-label="对话阶段">{Object.entries(survey.stages).map(([id, label], index) => <span key={id} aria-current={q?.stage === id ? "step" : undefined}><i aria-hidden="true">{index + 1}</i>{label}</span>)}</nav>
    <div className={`conversation-scroll ${opening ? "opening-conversation" : ""}`} ref={scroll} onScroll={() => { const el = scroll.current; if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100; }}><div className="conversation-content" ref={content}>
      <AdvisorHistory conversation={conversation} sessionId={session.assessment.session_id} live={live} opening={opening} outgoing={outgoing} deduplicatePrompts/>
      {!outgoing && <section className="chat-assistant-message" aria-label="当前对话">
        <span className="message-avatar" aria-hidden="true">{!promptInHistory && <Leaf size={21}/>}</span>
        <div className="message-body">
          {q ? <>
            {editing && <p className="guided-question-help">正在修改已答内容 · 当前记录：{wellnessAnswerLabel(q, survey.answers[q.id])}</p>}
            {!promptInHistory && <RevealedQuestion key={q.id} text={q.text} opening={opening}/>}
            {!promptInHistory && q.help && <p className="guided-question-help">{q.help}</p>}
            {!blocked && !recovery && <Choices key={`${q.id}:${survey.revision}`} question={q} initial={survey.answers[q.id]} disabled={disabled} onAnswer={onAnswer}/>}
            {proposedValue != null && <div className="guided-conflict" role="status"><p>之前记录的是「{q.id in survey.answers ? wellnessAnswerLabel(q, survey.answers[q.id]) : "尚未记录"}」，这次理解为「{wellnessAnswerLabel(q, proposedValue as WellnessValue)}」。现在以哪一个为准？</p><div className="chat-options"><button disabled={disabled} onClick={() => onAccept(proposedValue as WellnessValue)}>使用新回答</button><button disabled={disabled} onClick={onKeep}>保留原回答</button></div></div>}
          </> : <><p>你的日常已经记录好了。接下来一起看看本次目标、生活习惯和个人营养报告。</p><button className="button primary small" disabled={disabled} onClick={onFinish}>查看我的报告<ArrowRight size={17}/></button></>}
          {recovery}
        </div>
      </section>}
      {thinking && <p className="guided-thinking" role="status"><span/>正在理解你的回答…</p>}
      {error && <p className="notice subtle" role="alert">{error}</p>}
      {onStop && <button className="text-button guided-stream-action" onClick={onStop}>停止生成</button>}
      {onRetry && <button className="text-button guided-stream-action" disabled={disabled} onClick={onRetry}>重新生成回答</button>}
    </div></div>
    <AdvisorComposer health={health} text={text} onChange={onText} onSubmit={onSend} disabled={disabled} blockedReason={blocked} placeholder={q?.kind === "number" ? `输入数字${q.unit ? `（${q.unit}）` : ""}，也可以用自己的话回答…` : "回答当前问题，或告诉我想修改的信息…"}/>
    <AdvisorModeNotice health={health}/>
  </section></div>;
}
