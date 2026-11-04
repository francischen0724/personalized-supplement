"use client";
import type { ReactNode } from "react";
import { Leaf, Send } from "lucide-react";
import type { Conversation } from "@/lib/conversation";
import type { Health, SessionView } from "@/lib/types";
import type { WellnessQuestion, WellnessValue } from "@/lib/wellness";
import { DataNotice } from "./shared";

export function QuestionAssistant({ question, session, health, conversation, live, text, disabled, thinking, error, recovery, onText, onSend, onStop, onRetry, onAccept, onKeep }: {
  question?: WellnessQuestion; session: SessionView; health: Health; conversation?: Conversation;
  live?: { replyId: string; text: string }; text: string; disabled: boolean; thinking: boolean;
  error?: string; recovery?: ReactNode; onText: (text: string) => void; onSend: () => void;
  onStop?: () => void; onRetry?: () => void; onAccept: (value: WellnessValue) => void; onKeep: () => void;
}) {
  const reply = session.advisor_reply;
  const proposal = reply?.wellness_question_id === question?.id ? reply?.proposed_wellness_value : null;
  const turns = conversation?.turns.filter(t => t.prompt === question?.text && t.kind === "message").slice(-4) || [];
  const label = (value: WellnessValue) => Array.isArray(value) ? value.map(v => question?.options[v] || v).join("、") : question?.options[String(value)] || `${value}${question?.unit || ""}`;
  return <aside className="question-assistant" aria-label="当前问题的 AI 辅助">
    <div className="question-assistant-heading"><Leaf size={18}/><strong>有疑问，和 Advisor 聊聊</strong><span>回答或解释当前题目</span></div>
    {turns.length > 0 && <div className="question-assistant-messages" aria-label="本题交流记录">
      {turns.map(turn => <article key={turn.id}><p className="question-assistant-user">{turn.text}</p>
        {live && live.replyId === turn.sourceReplyId ? <p data-streaming="true">{live.text || "正在组织回答…"}<span className="typing-cursor"/></p> : turn.reply && <p>{turn.reply.text}</p>}
      </article>)}
    </div>}
    {proposal != null && <div className="question-answer-conflict" role="status"><p>{reply?.message}</p><strong>新回答：{label(proposal as WellnessValue)}</strong><div className="actions"><button className="button primary small" disabled={disabled} onClick={() => onAccept(proposal as WellnessValue)}>使用新回答</button><button className="button secondary small" disabled={disabled} onClick={onKeep}>保留原回答</button></div></div>}
    {recovery || (question && <form onSubmit={e => { e.preventDefault(); if (!disabled && text.trim() && proposal == null) onSend(); }}>
      <label htmlFor="question-assistant-input">也可以用自己的话回答</label>
      <div className="question-assistant-composer"><textarea id="question-assistant-input" rows={2} value={text} disabled={disabled || proposal != null} placeholder="例如：这道题是什么意思？或补充你的具体情况…" onChange={e => onText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!disabled && text.trim() && proposal == null) onSend(); } }}/><button aria-label="发送给 Advisor" disabled={disabled || !text.trim() || proposal != null}><Send size={18}/></button></div>
      <p className="helper">这里先处理当前题，其他情况会在后续问题中继续了解。明确回答直接记录，修改已有答案时先确认。</p>
    </form>)}
    {thinking && <p role="status">正在理解这道题的回答…</p>}
    {error && <p role="alert">{error}</p>}
    {onStop && <button className="text-button" onClick={onStop}>停止生成</button>}
    {onRetry && <button className="text-button" disabled={disabled} onClick={onRetry}>重新生成回答</button>}
    {!question && <p>本次评估已完成。可以查看报告，或回到上一题修改答案。</p>}
    {health.language_provider === "mock" ? <p className="helper">Mock 演示仅支持预设文字，例如年龄题回答“我26岁”。其他回答可用上方选项填写。</p> : <DataNotice health={health}/>}
  </aside>;
}
