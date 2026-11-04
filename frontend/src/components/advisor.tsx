"use client";
import { useState } from "react";
import { Check, Leaf, Send, RefreshCw } from "lucide-react";
import demos from "@/lib/demo-data.json";
import type { ActiveQuestion, Config, Constraints, FieldSpec, FormValue, Health, RecommendationRun, RunView, SessionView } from "@/lib/types";
import { assessmentScreen } from "@/lib/view";
import { fieldValue, money, validInput } from "@/lib/display";
import { FieldInput } from "./field-input";
import { BudgetEditor, LifestyleInsights, PlanContents, PlanExclusions } from "./results";
import { frozenProductNames, PlanDownloads } from "./daily-plan";
import { DataNotice, Eyebrow } from "./shared";

// Only acknowledged interactions from this mounted page. Never rebuild speech from a profile.
export type AdvisorTurn = { id: string; prompt?: string; text: string; profileVersion: number; runId?: string; kind?: "message" | "action" };
export type Conversation = { sessionId: string; origin: "new" | "preset" | "restored"; turns: AdvisorTurn[] };

export function AdvisorHistory({ conversation, sessionId, chat = false }: { conversation?: Conversation; sessionId: string; chat?: boolean }) {
  const active = conversation?.sessionId === sessionId ? conversation : undefined;
  const latest = chat ? [...(active?.turns || [])].reverse().find(t => t.kind === "message") : undefined;
  return <div className="advisor-history" aria-label="本页对话记录">
    <div className="advisor-intro"><span className="advisor-avatar"><Leaf size={20}/></span><div><strong>ABL Wellness Advisor</strong><p>一起了解你的日常，确认信息后，再探索你的每日方案。</p></div></div>
    {!active || active.origin === "restored" ? <div className="recovery-note"><RefreshCw size={16}/><div><strong>已恢复上次评估进度</strong><p>已恢复资料、当前步骤与方案。此前的聊天文字暂不恢复；下方只展示本页已成功同步的交互。</p></div></div>
      : active.origin === "preset" ? <p className="recovery-note">已载入虚构演示资料，下面从当前进度继续。</p>
      : <p className="conversation-note">不用先想问什么，跟着下面的问题回答即可。有选项就点选，有其他情况再补充。</p>}
    {Boolean(active?.turns.length) && <details className="compact-history"><summary>查看本页已完成的交流（{active!.turns.length}）</summary>
      {active!.turns.map(turn => <article className="compact-turn" key={turn.id}>
        {turn.prompt && <p className="muted">{turn.prompt}</p>}<p>{turn.text}</p>
      </article>)}
    </details>}
    {latest && <div className="chat-user-message" aria-label="最近一条已发送的消息">{latest.text}</div>}

  </div>;
}

const stateCopy: Record<string, [string, string]> = {
  question: ["正在了解你", "先确认必要信息，再生成模拟方案。"],
  confirmation: ["等待你的确认", "AI 整理的信息尚未全部确认。请在对话中核对来源与差异。"],
  fallback: ["换一种方式继续", "这段描述尚未写入画像。可以手动补充、重试或放弃。"],
  processing: ["正在整理描述", "请稍候，整理完成后仍需由你确认。"],
  ready: ["可以生成方案了", "必要信息已收集完成。请在对话中生成你的 Demo 方案。"],
  review: ["暂缓自动方案", "当前情况超出本 Demo 自动配置支持范围，需要专业人士进一步确认。"],
  incomplete: ["进度已保留", "还有信息需要确认，暂时不生成方案。"],
  refresh: ["正在同步", "请同步当前评估进度。"],
};

export function AdvisorSidebar({ session, config, run, prior, uncertain, disabled, onEdit }: {
  session: SessionView; config: Config; run?: RecommendationRun; prior?: RunView; uncertain: boolean; disabled: boolean; onEdit: () => void;
}) {
  const screen = assessmentScreen(session);
  // The backend pointer and current flag are selected by currentRun; readiness is also required.
  const current = !uncertain && screen === "ready" && run?.id === session.current_run_id ? run : undefined;
  const [title, description] = uncertain ? ["正在确认操作状态", "操作可能已提交，完成同步前暂不展示当前方案。"] : stateCopy[screen];
  return <aside className="advisor-sidebar" aria-label="个人方案侧栏" id="personal-plan">
    <a className="mobile-plan-link text-button" href="#advisor-dialog">返回对话 ↑</a>
    <header className="sidebar-heading"><span className="eyebrow">YOUR DAILY PACK</span><span className="pill neutral">DEMO</span></header>
    {current ? <><div className="sidebar-status"><h2>你的每日方案</h2><p>基于已确认资料 · 30 天模拟组合</p><span className="pill"><Check size={13}/> 与当前信息一致</span></div><PlanContents run={current} disabled={disabled}/></>
      : <><div className="sidebar-status"><span className="sidebar-symbol"><Leaf size={26}/></span><h2>{title}</h2><p>{description}</p></div>
        {prior && <div className="notice stale"><RefreshCw size={16}/><p>方案暂不可用。请先完成当前输入的确认或处理。</p></div>}
      </>}
    {prior && <details className="history-card"><summary>历史方案 · 仅作参考</summary><p>此方案已失效，不能作为当前配置。</p><p>{prior.run.selected_product_ids.map(id => frozenProductNames(prior.run)[id] || id).join("、") || "未选择模拟商品"} · {money(prior.run.total_monthly_cost_cents)} / 30 天</p><PlanDownloads run={prior.run} disabled={disabled}/></details>}
  </aside>;
}

export function AdvisorResult({ run, session, disabled, onOptimize, onEdit, children }: {
  run: RecommendationRun; session: SessionView; disabled: boolean; onOptimize: (constraints: Constraints) => void; onEdit: () => void; onDescribe?: () => void; children?: React.ReactNode;
}) {
  const [panel, setPanel] = useState<"why" | "budget" | "alternatives">();
  const reasons = [...new Set(run.daily_plan?.lines.flatMap(line => line.explanations) || Object.values(run.explanations || {}))];
  return <div className="advisor-result"><section className="surface result-message"><Eyebrow>方案已记录</Eyebrow><h1>你的方案准备好了。</h1><p className="lead">组合明细在个人方案栏。继续说说你想了解或调整的地方。</p><a className="mobile-plan-link text-button" href="#personal-plan">查看个人方案 ↓</a></section>
    {children}
    <details className="lifestyle-details"><summary>生活方式提示 · 先从日常做起</summary><LifestyleInsights run={run}/></details>
    <details className="advisor-actions"><summary>也可以使用快捷操作</summary><div>
      <button disabled={disabled} aria-pressed={panel === "why"} onClick={() => setPanel("why")}>为什么推荐这些？</button>
      <button disabled={disabled} aria-pressed={panel === "budget"} onClick={() => setPanel("budget")}>调整预算</button>
      <button disabled={disabled} onClick={onEdit}>修改我的信息</button>
      <button disabled={disabled} aria-pressed={panel === "alternatives"} onClick={() => setPanel("alternatives")}>其他候选为什么未选</button>
    </div></details>
    {panel === "why" && <section className="surface explanation-panel"><h2>这份方案的依据</h2>{reasons.length ? reasons.map((reason, i) => <p key={i}>{reason}</p>) : <p>根据当前演示规则与组合限制，没有需要加入的新增模拟补充剂。</p>}<p className="fine-print">以上来自当前方案保存的演示规则解释，不是新的医学判断。</p></section>}
    {panel === "budget" && <BudgetEditor constraints={session.constraints} disabled={disabled} onOptimize={onOptimize}/>}
    {panel === "alternatives" && <PlanExclusions run={run} open/>}

  </div>;
}

export function AdvisorModeNotice({ health }: { health: Health }) {
  return <details className="advisor-mode-notice"><summary>{health.language_provider === "mock" ? "Mock 模式 · 自由描述仅支持预设示例" : `真实 AI · ${health.model} · 数据提示`}</summary><DataNotice health={health}/></details>;
}

export function AdvisorComposer({ health, text, onChange, onSubmit, disabled, blockedReason, question }: {
  health: Health; text: string; onChange: (value: string) => void; onSubmit: () => void;
  disabled: boolean; blockedReason?: string; question?: ActiveQuestion;
}) {
  return <section className="advisor-composer" aria-label="自由对话输入">
    <label htmlFor="advisor-message">{question ? "有其他情况？在这里补充（选填）" : "继续和 Advisor 聊聊"}</label>
    <textarea id="advisor-message" rows={2} maxLength={20000} value={text} disabled={disabled || Boolean(blockedReason)} onChange={e => onChange(e.target.value)} placeholder={blockedReason || (question ? "优先回答上方问题；选项不合适时，可以在这里说明……" : "说说你想了解或修改的地方……")} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!disabled && !blockedReason && text.trim()) onSubmit(); } }}/>
    {health.language_provider === "openai" && <p className="composer-data-note">此处文字会发送给 AI 服务商理解，请勿填写不必要的敏感信息。问题内点选和填写不调用 AI。</p>}
    <div className="composer-submit"><span>{blockedReason || "Enter 发送 · Shift + Enter 换行 · 资料修改先确认"}</span><button className="button primary" disabled={disabled || Boolean(blockedReason) || !text.trim()} onClick={onSubmit}>发送<Send size={16}/></button></div>
    {health.language_provider === "mock" && <details className="mock-examples"><summary>Mock 仅支持预设描述，查看示例</summary><div>{demos.mockExamples.map(example => <button key={example.id} disabled={disabled} onClick={() => onChange(example.text)}>{example.text}</button>)}</div></details>}
  </section>;
}

export function AdvisorQuestion({ question, field, disabled, onAnswer, onStop, pendingSafety = [] }: {
  question: ActiveQuestion; field: FieldSpec; disabled: boolean;
  onAnswer: (action: string, value?: FormValue) => void; onStop: () => void; pendingSafety?: string[];
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [value, setValue] = useState<FormValue>(undefined);
  const [nameText, setNameText] = useState("");
  const [enterNames, setEnterNames] = useState(false);
  const multiple = field.value_type === "enum_list";
  const numeric = field.value_type === "number" || field.value_type === "integer";
  const names = field.value_type === "string_list";
  const answerValue = names ? nameText.split(/[,，]/).map(s => s.trim()) : value;
  const choices = field.value_type === "boolean" ? [["true", "是"], ["false", "否"]] : Object.entries(question.options);
  return <section className="chat-assistant-message" aria-label="Advisor 问题">
    <span className="chat-speaker"><Leaf size={17}/>ABL Advisor</span>
    <h2>{question.text}</h2>
    <p className="chat-answer-hint">{numeric ? "填写数字后发送即可；不确定时也可以告诉我。" : multiple ? "请选择符合你的选项，再点发送选择。" : names ? "没有就点选「没有」；有的话可以填写名称。" : "请选择符合你的选项，我会接着引导下一步。"}</p>
    {!numeric && <div className="chat-options" role="group" aria-label={field.label}>
      {choices.map(([value, label]) => <button key={value} disabled={disabled} aria-pressed={multiple ? selected.includes(value) : undefined} onClick={() => multiple ? setSelected(previous => previous.includes(value) ? previous.filter(v => v !== value) : [...previous, value]) : onAnswer("answer", field.value_type === "boolean" ? value === "true" : value)}>{label}</button>)}
      {(field.value_type === "string_list" || (multiple && (field.min_items || 0) === 0)) && <button disabled={disabled} onClick={() => onAnswer("answer", [])}>没有</button>}
      {names && <button disabled={disabled} aria-pressed={enterNames} onClick={() => setEnterNames(!enterNames)}>填写名称</button>}
    </div>}
    {(numeric || (names && enterNames)) && <form className="chat-direct-answer" onSubmit={e => { e.preventDefault(); if (!disabled && validInput(field, answerValue)) onAnswer("answer", answerValue); }}>
      {numeric ? <FieldInput field={field} value={value} onChange={setValue} disabled={disabled}/>
        : <label>{field.label}（多个名称用逗号分隔）<input aria-label={field.label} disabled={disabled} value={nameText} onChange={e => setNameText(e.target.value)}/></label>}
      <button className="button secondary small" type="submit" disabled={disabled || !validInput(field, answerValue)}>发送回答<Send size={14}/></button>
    </form>}
    {multiple && <button className="text-button" disabled={disabled || selected.length < (field.min_items || 1) || Boolean(field.max_items && selected.length > field.max_items)} onClick={() => onAnswer("answer", selected)}>发送选择<Send size={14}/></button>}
    <details className="chat-additional"><summary>这一步怎么回答？</summary><p>{question.help_text || "按自己的实际情况回答。不确定的内容可以选择「不确定」，不会默认当作没有。"}</p><p>按上方提示填写或点选即可。若选项不能表达你的情况，可在下方输入框补充，整理后会请你确认。</p></details>
    {pendingSafety.length > 1 && <details className="chat-additional"><summary>也可以一起补充的事项</summary><p>{pendingSafety.join("、")}。请逐项说明哪些没有；未提到的内容仍会继续确认。</p></details>}
    <div className="chat-question-actions"><button disabled={disabled} onClick={() => onAnswer("unknown")}>不确定</button><button disabled={disabled} onClick={() => onAnswer("decline")}>暂不回答</button><button disabled={disabled} onClick={onStop}>保留进度</button></div>
  </section>;
}

export function AdvisorResponseCard({ session, disabled, onConfirm, onDismiss }: {
  session: SessionView; disabled: boolean; onConfirm: (id: string) => void; onDismiss: (id: string) => void;
}) {
  const reply = session.advisor_reply;
  if (!reply) return null;
  return <section className={`advisor-response ${reply.kind}`} aria-label="Advisor 回复">
    <p className="reply-text">{reply.message}</p>
    {reply.kind === "budget" && reply.proposed_constraints && <>
      <dl className="budget-proposal"><div><dt>目前预算上限</dt><dd>{session.constraints.monthly_budget_cents == null ? "不限预算" : money(session.constraints.monthly_budget_cents)} / 30 天</dd></div><div><dt>修改为</dt><dd>{money(reply.proposed_constraints.monthly_budget_cents!)} / 30 天</dd></div></dl>
      <p className="fine-print">这是预算上限，并非最终报价。保留现有商品数和每日单位上限，确认后重新计算。</p>
      <div className="actions"><button className="button primary" disabled={disabled} onClick={() => onConfirm(reply.id)}>确认预算并更新方案</button><button className="button ghost" disabled={disabled} onClick={() => onDismiss(reply.id)}>保留原预算</button></div>
    </>}
  </section>;
}

export function describeUpdates(updates: Record<string, unknown>, config: Config): string {
  return Object.entries(updates).map(([id, value]) => {
    const field = config.fields.fields.find(f => f.id === id);
    return field ? `${field.label}：${fieldValue(field, value)}` : id;
  }).join("；");
}
