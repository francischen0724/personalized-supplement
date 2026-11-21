"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Leaf, Loader2, Mic, Send, RefreshCw, Volume2, X } from "lucide-react";
import demos from "@/lib/demo-data.json";
import type { ActiveQuestion, Config, Constraints, FieldSpec, FormValue, Health, RecommendationRun, RunView, SessionView } from "@/lib/types";
import { assessmentScreen } from "@/lib/view";
import { fieldValue, money } from "@/lib/display";
import { chatPlaceholder } from "@/lib/chat-answer";
import { ProgressiveText } from "./progressive-text";
import { BudgetEditor, LifestyleInsights, PlanExclusions } from "./results";
import { useLocale } from "@/lib/i18n";
import { PackCart, addBlock, cartCatalog } from "./pack-cart";
import { applyCartProposal, cartSummary, readCart, useCart, type CartProposal } from "@/lib/cart";
import { frozenProductNames, PlanDownloads } from "./daily-plan";
import { DataNotice, Eyebrow } from "./shared";
import { INTAKE_INTRO, RevealedQuestion } from "./intake-message";
import { MedicationPicker } from "./medication-picker";
import { transcribe, useVoiceRecorder, voiceSupported, VoiceError, WAVE_BARS } from "@/lib/voice";
import { readAloudSupported, toggleReading, useReading } from "@/lib/speech";

/**
 * Speaker icon on the right of an Advisor message: tap to hear it, tap again to stop.
 * Shows a small spinner while the voice is prepared and moving bars while it plays.
 */
export function ReadAloud({ id, text, sessionId }: { id: string; text: string; sessionId: string }) {
  const phase = useReading(id);
  const [supported, setSupported] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setSupported(readAloudSupported()); }, []);
  if (!supported || !text.trim()) return null;
  return <span className="read-aloud-slot">
    <button type="button" className={`read-aloud ${phase ?? ""}`} aria-pressed={Boolean(phase)} aria-label={phase ? "停止朗读" : "朗读这条回复"} title={phase ? "停止朗读" : "朗读"}
      onClick={async () => { setError(""); const failure = await toggleReading(id, text, sessionId); if (failure) setError(failure); }}>
      {phase === "loading" ? <Loader2 size={16} className="read-aloud-spin" aria-hidden="true"/>
        : phase === "playing" ? <span className="read-aloud-bars" aria-hidden="true"><i/><i/><i/><i/></span>
        : <Volume2 size={16} aria-hidden="true"/>}
    </button>
    {error && <span className="read-aloud-error" role="alert">{error}</span>}
  </span>;
}

/** Live waveform while recording: recent loudness as bars, newest on the right. */
function Waveform({ levels }: { levels: number[] }) {
  const bars = [...Array(Math.max(0, WAVE_BARS - levels.length)).fill(0), ...levels];
  return <div className="composer-wave" role="img" aria-label="正在录音，波形显示音量">
    {bars.map((level, index) => <span key={index} style={{ height: `${Math.max(8, Math.round(level * 100))}%` }}/>)}
  </div>;
}

import type { Conversation } from "@/lib/conversation";
export type { Conversation } from "@/lib/conversation";

export function AdvisorHistory({ conversation, sessionId, animatedReplyId, live, opening = false, outgoing, deduplicatePrompts = false, intro = true }: { conversation?: Conversation; sessionId: string; animatedReplyId?: string; live?: { replyId: string; text: string }; opening?: boolean; outgoing?: { text: string; prompt?: string }; deduplicatePrompts?: boolean;
  /** The fixed introduction at the top; the guided chat greets in its first turn instead. */
  intro?: boolean }) {
  const active = conversation?.sessionId === sessionId ? conversation : undefined;
  return <div className="advisor-history" aria-label="聊天记录">
    {!opening && intro && <div className="advisor-intro"><span className="message-avatar"><Leaf size={22}/></span><p>{INTAKE_INTRO}</p></div>}
    {!active || active.origin === "restored" ? <div className="recovery-note"><RefreshCw size={16}/><div><strong>已恢复上次评估进度</strong><p>{active?.turns.length ? "已恢复保存的近期问答；更早的页面聊天可能未保留。" : "此标签页没有此前的聊天记录，从当前问题继续。"}</p></div></div>
      : active.origin === "cached" ? <p className="conversation-note">已恢复上次评估进度</p>
      : active.origin === "preset" ? <p className="recovery-note">已载入虚构演示资料，下面从当前进度继续。</p>
      : null}
    {active?.turns.map((turn, index) => <article className="chat-turn" key={turn.id}>
      {turn.prompt && (!deduplicatePrompts || turn.prompt !== active.turns[index - 1]?.prompt || active.turns[index - 1]?.resumePrompt) && <div className="chat-assistant-history speakable"><span className="message-avatar" aria-hidden="true"><Leaf size={21}/></span><p>{turn.prompt}</p><ReadAloud id={`${turn.id}:prompt`} text={turn.prompt} sessionId={sessionId}/></div>}
      {turn.kind === "action" ? <p className="chat-action-record">{turn.text}</p> : <div className="chat-user-message">{turn.text}</div>}
      {(turn.reply || (live && live.replyId === turn.sourceReplyId)) && <div className="chat-assistant-history speakable"><span className="message-avatar" aria-hidden="true"><Leaf size={21}/></span>{turn.reply && !(live && live.replyId === turn.sourceReplyId) && <ReadAloud id={turn.reply.id} text={turn.reply.text} sessionId={sessionId}/>}<div>
        {live && live.replyId === turn.sourceReplyId ? <p data-streaming="true">{live.text || "正在组织回答…"}<span className="typing-cursor"/></p>
          : turn.reply?.status ? <><p>{turn.reply.text}</p>{turn.reply.status !== "completed" && <p className="helper">{turn.reply.status === "streaming" ? "回答尚未完成，正在同步状态…" : "此回答未完成，仅保留已收到的内容。"}</p>}</>
          : turn.reply && <ProgressiveText text={turn.reply.text} animate={turn.reply.id === animatedReplyId}/>}
      </div></div>}
    </article>)}
    {outgoing && <article className="chat-turn" data-pending="true">
      {outgoing.prompt && (!deduplicatePrompts || outgoing.prompt !== active?.turns.at(-1)?.prompt || active?.turns.at(-1)?.resumePrompt) && <div className="chat-assistant-history"><span className="message-avatar"><Leaf size={21}/></span><p>{outgoing.prompt}</p></div>}
      <div className="chat-user-message">{outgoing.text}</div>
    </article>}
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

export function AdvisorSidebar({ session, config, run, prior, uncertain, disabled, onEdit, onCheckout }: {
  session: SessionView; config: Config; run?: RecommendationRun; prior?: RunView; uncertain: boolean; disabled: boolean; onEdit: () => void; onCheckout?: () => void;
}) {
  const screen = assessmentScreen(session);
  // The backend pointer and current flag are selected by currentRun; readiness is also required.
  const current = !uncertain && screen === "ready" && run?.id === session.current_run_id ? run : undefined;
  // Same cart state as the report and checkout, keyed by run.
  const cart = useCart(current?.id);
  const [title, description] = uncertain ? ["正在确认操作状态", "操作可能已提交，完成同步前暂不展示当前方案。"] : stateCopy[screen];
  return <aside className="advisor-sidebar" aria-label="个人方案侧栏" id="personal-plan">
    <a className="mobile-plan-link text-button" href="#advisor-dialog">返回对话 ↑</a>
    {current ? <PackCart embedded session={session} run={current} cart={cart} complete disabled={disabled} onCheckout={onCheckout}/>
      : <><header className="sidebar-heading"><span className="eyebrow">个人方案</span><span className="pill neutral">模拟数据</span></header><div className="sidebar-status"><span className="sidebar-symbol"><Leaf size={26}/></span><h2>{title}</h2><p>{description}</p></div>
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
  return <div className="advisor-result">{(!session.advisor_reply || session.advisor_reply.kind === "profile") && <section className="surface result-message"><Eyebrow>方案已记录</Eyebrow><h1>你的方案准备好了。</h1><p className="lead">商品明细在右侧的营养包里。继续说说你想了解或调整的地方。</p><a className="mobile-plan-link text-button" href="#personal-plan">查看营养包 ↓</a></section>}
    {children}
    <details className="lifestyle-details"><summary>生活方式提示 · 先从日常做起</summary><LifestyleInsights run={run}/></details>
    <div className="advisor-actions"><p>接下来想聊什么？</p><div>
      <button disabled={disabled} aria-pressed={panel === "why"} onClick={() => setPanel("why")}>为什么推荐这些？</button>
      <button disabled={disabled} aria-pressed={panel === "budget"} onClick={() => setPanel("budget")}>调整预算</button>
      <button disabled={disabled} onClick={onEdit}>修改我的信息</button>
      <button disabled={disabled} aria-pressed={panel === "alternatives"} onClick={() => setPanel("alternatives")}>其他候选为什么未选</button>
    </div></div>
    {panel === "why" && <section className="surface explanation-panel"><h2>这份方案的依据</h2>{reasons.length ? reasons.map((reason, i) => <p key={i}>{reason}</p>) : <p>根据当前演示规则与组合限制，没有需要加入的新增模拟补充剂。</p>}<p className="fine-print">以上来自当前方案保存的演示规则解释，不是新的医学判断。</p></section>}
    {panel === "budget" && <BudgetEditor constraints={session.constraints} disabled={disabled} onOptimize={onOptimize}/>}
    {panel === "alternatives" && <PlanExclusions run={run} open/>}

  </div>;
}

export function AdvisorModeNotice({ health }: { health: Health }) {
  return <details className="advisor-mode-notice"><summary>{health.language_provider === "mock" ? "演示信息" : "AI 与数据说明"}</summary><DataNotice health={health}/></details>;
}

/**
 * Tap to speak, tap ✓ to turn it into text in the input box (like ChatGPT dictation).
 * The text is only put in the box: the user reads or edits it, then sends it as usual.
 */
function VoiceInput({ sessionId, disabled, text, onChange, onFocus }: { sessionId: string; disabled: boolean; text: string; onChange: (value: string) => void; onFocus: () => void }) {
  const [error, setError] = useState("");
  const latest = useRef(text);
  latest.current = text;
  const voice = useVoiceRecorder(() => void done());
  const [supported, setSupported] = useState(false);
  useEffect(() => { setSupported(voiceSupported()); }, []);
  async function begin() {
    setError("");
    try { await voice.start(); } catch { setError("需要允许使用麦克风才能语音输入，也可以直接打字。"); voice.setState("idle"); }
  }
  async function done() {
    const audio = await voice.finish();
    if (!audio) { voice.setState("idle"); return; }
    voice.setState("transcribing");
    try {
      const words = await transcribe(sessionId, audio);
      if (words) { onChange(latest.current.trim() ? `${latest.current.trim()} ${words}` : words); onFocus(); }
      else setError("没听清，可以再说一次，或者直接打字。");
    } catch (failure) {
      setError(failure instanceof VoiceError ? failure.message : "没听清，可以再说一次，或者直接打字。");
    } finally { voice.setState("idle"); }
  }
  if (!supported) return null;
  const clock = `${Math.floor(voice.seconds / 60)}:${String(voice.seconds % 60).padStart(2, "0")}`;
  return <div className={`composer-voice ${voice.state === "recording" ? "recording" : ""}`}>
    {voice.state === "idle" && <button type="button" className="composer-mic" aria-label="语音输入" title="语音输入" disabled={disabled} onClick={() => void begin()}><Mic size={19}/></button>}
    {voice.state === "recording" && <div className="composer-recording" role="status">
      <button type="button" className="composer-mic" aria-label="取消录音" title="取消" onClick={() => voice.cancel()}><X size={17}/></button>
      <Waveform levels={voice.levels}/>
      <span className="composer-clock" aria-label={`正在听，已录 ${clock}`}>{clock}</span>
      <button type="button" className="composer-mic confirm" aria-label="完成，转成文字" title="完成" onClick={() => void done()}><Check size={17}/></button>
    </div>}
    {voice.state === "transcribing" && <span className="composer-recording" role="status">正在转成文字…</span>}
    {error && <span className="composer-voice-error" role="alert">{error}</span>}
  </div>;
}

export function AdvisorComposer({ health, text, onChange, onSubmit, disabled, blockedReason, field, enteringNames = false, onCancelNames, error, placeholder, voiceSessionId }: {
  health: Health; text: string; onChange: (value: string) => void; onSubmit: () => void;
  disabled: boolean; blockedReason?: string; field?: FieldSpec; enteringNames?: boolean; onCancelNames?: () => void; error?: string; placeholder?: string;
  /** Shows the voice button; its text fills the box and is sent like typing. */
  voiceSessionId?: string;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (input.current) { input.current.style.height = "auto"; input.current.style.height = `${Math.min(input.current.scrollHeight, 120)}px`; } }, [text]);
  return <section className="advisor-composer" aria-label="自由对话输入"><div className="composer-inner">
    {enteringNames && <div className="composer-context">填写{field?.label}<button aria-label="取消名称填写" onClick={onCancelNames} disabled={disabled}>×</button></div>}
    <div className="composer-input-row">
      <label className="sr-only" htmlFor="advisor-message">给 ABL Advisor 发消息</label>
      <textarea ref={input} id="advisor-message" rows={1} maxLength={20000} value={text} disabled={disabled || Boolean(blockedReason)} onChange={e => onChange(e.target.value)} placeholder={blockedReason || placeholder || chatPlaceholder(field, enteringNames)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!disabled && !blockedReason && text.trim()) onSubmit(); } }}/>
      {voiceSessionId && !enteringNames && <VoiceInput sessionId={voiceSessionId} disabled={disabled || Boolean(blockedReason)} text={text} onChange={onChange} onFocus={() => input.current?.focus()}/>}
      <button className="composer-send" aria-label="发送" title="发送" disabled={disabled || Boolean(blockedReason) || !text.trim()} onClick={onSubmit}><Send size={21}/></button>
    </div>
    {error && <p className="composer-error" role="alert">{error}</p>}
    <div className="composer-footer">{!blockedReason && health.language_provider === "openai" && <p className="composer-data-note">回答由 AI 理解，请勿输入不必要的敏感信息。{voiceSessionId && health.transcription_provider === "openai" && "语音会发给 AI 服务转成文字，录音不保存。"}</p>}<AdvisorModeNotice health={health}/></div>
    {health.language_provider === "mock" && <details className="mock-examples"><summary>试试示例描述</summary><div>{demos.mockExamples.map(example => <button key={example.id} disabled={disabled} onClick={() => onChange(example.text)}>{example.text}</button>)}</div></details>}
  </div></section>;
}

export function AdvisorQuestion({ question, field, disabled, onAnswer, onEnterNames, opening = false }: {
  question: ActiveQuestion; field: FieldSpec; disabled: boolean;
  onAnswer: (action: string, value?: FormValue) => void; onEnterNames?: () => void; opening?: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [medicationsOpen, setMedicationsOpen] = useState(false);
  const multiple = field.value_type === "enum_list";
  const numeric = field.value_type === "number" || field.value_type === "integer";
  const names = field.value_type === "string_list";
  const choices = field.value_type === "boolean" ? [["true", "是"], ["false", "否"]] : Object.entries(question.options);
  return <section className="chat-assistant-message" aria-label="Advisor 问题">
    <span className="message-avatar" aria-hidden="true"><Leaf size={21}/></span>
    <div className="message-body"><RevealedQuestion text={question.text} opening={opening}/>
      {!numeric && <div className="chat-options" role="group" aria-label={field.label}>
        {choices.map(([value, label]) => <button key={value} disabled={disabled} aria-pressed={multiple ? selected.includes(value) : undefined} onClick={() => multiple ? setSelected(previous => previous.includes(value) ? previous.filter(v => v !== value) : [...previous, value]) : onAnswer("answer", field.value_type === "boolean" ? value === "true" : value)}>{label}</button>)}
        {(names || (multiple && (field.min_items || 0) === 0)) && <button disabled={disabled} onClick={() => onAnswer("answer", [])}>没有</button>}
        {names && <button disabled={disabled} onClick={onEnterNames}>填写名称</button>}
        {field.id === "medications" && <button disabled={disabled} onClick={() => setMedicationsOpen(true)}>搜索并选择药物</button>}
      </div>}
      {multiple && <button className="text-button" disabled={disabled || selected.length < (field.min_items || 1) || Boolean(field.max_items && selected.length > field.max_items)} onClick={() => onAnswer("answer", selected)}>发送选择<Send size={14}/></button>}
    </div>
    {medicationsOpen && <MedicationPicker onClose={() => setMedicationsOpen(false)} onSubmit={names => { setMedicationsOpen(false); onAnswer("answer", names); }}/>}
  </section>;
}

export function AdvisorResponseCard({ session, run, disabled, onConfirm, onDismiss, onCartDone, messageInHistory = false }: {
  session: SessionView; disabled: boolean; onConfirm: (id: string) => void; onDismiss: (id: string) => void; messageInHistory?: boolean;
  /** The current pack, for cart changes proposed in chat. */
  run?: RecommendationRun;
  /** A cart change was applied or declined; clears the card with this message. */
  onCartDone?: (id: string, message: string) => void;
}) {
  const reply = session.advisor_reply;
  if (!reply || (messageInHistory && reply.kind !== "budget" && reply.kind !== "cart")) return null;
  return <section className={`advisor-response ${reply.kind}`} aria-label="Advisor 回复">
    {!messageInHistory && <p className="reply-text">{reply.message}</p>}
    {reply.kind === "budget" && reply.proposed_constraints && (() => {
      const proposed = reply.proposed_constraints, current = session.constraints;
      // Before the first pack the limits are only kept; the first pack then uses them.
      const hasPack = Boolean(session.current_run_id);
      return <>
        <dl className="budget-proposal">
          {(proposed.monthly_budget_cents ?? null) !== (current.monthly_budget_cents ?? null) && <><div><dt>目前预算上限</dt><dd>{current.monthly_budget_cents == null ? "不限预算" : money(current.monthly_budget_cents)} / 30 天</dd></div><div><dt>修改为</dt><dd>{proposed.monthly_budget_cents == null ? "不限预算" : `${money(proposed.monthly_budget_cents)} / 30 天`}</dd></div></>}
          {(proposed.max_daily_demo_units ?? null) !== (current.max_daily_demo_units ?? null) && <><div><dt>每天数量上限</dt><dd>{current.max_daily_demo_units == null ? "不限" : `${current.max_daily_demo_units} 个单位`}</dd></div><div><dt>修改为</dt><dd>{proposed.max_daily_demo_units == null ? "不限" : `每天最多 ${proposed.max_daily_demo_units} 个单位`}</dd></div></>}
        </dl>
        <p className="fine-print">{hasPack ? "这是上限，并非最终报价。确认后按新的限制重新计算。" : "这是上限，并非最终报价。确认后先记下，生成营养包时就按这个配置。"}</p>
        <div className="actions"><button className="button primary" disabled={disabled} onClick={() => onConfirm(reply.id)}>{hasPack ? "确认并更新方案" : "确认，生成时按这个配置"}</button><button className="button ghost" disabled={disabled} onClick={() => onDismiss(reply.id)}>{hasPack ? "保留原来的限制" : "先不设限制"}</button></div>
      </>;
    })()}
    {reply.kind === "cart" && reply.proposed_cart && run && run.id === session.current_run_id && (!reply.run_id || reply.run_id === run.id) && onCartDone && <CartProposalCard session={session} key={reply.id} proposal={reply.proposed_cart as CartProposal} run={run} disabled={disabled}
      onDone={message => onCartDone(reply.id, message)}/>}
  </section>;
}

/** A cart change asked for in chat: what changes and the new total; applied on confirm. */
function CartProposalCard({ session, proposal, run, disabled, onDone }: { session: SessionView; proposal: CartProposal; run: RecommendationRun; disabled: boolean; onDone: (message: string) => void }) {
  const cart = useCart(run.id);
  const next = applyCartProposal(cart.state, proposal);
  const { t } = useLocale();
  const [confirmationError, setConfirmationError] = useState("");
  const before = cartSummary(run, cart.state), after = cartSummary(run, next);
  function conflict(updated: typeof next) {
    const catalog = cartCatalog(run);
    const existing = session.assessment.profile.fields?.existing_supplements;
    const taken = Array.isArray(existing?.value) ? existing.value as string[] : [];
    const kept = cartSummary(run, updated).kept.map(item => item.line.sku_id);
    for (const id of proposal.restore ?? []) {
      const product = catalog.find(item => item.id === id);
      if (!product) return t("cartProductUnavailable");
      const block = addBlock(product, catalog, taken, kept, existing?.labels);
      if (block) return t(block.reason === "taken" ? "addBlockedTaken" : block.reason === "overlapTaken" ? "addBlockedOverlapTaken" : "addBlockedOverlapPack", { name: block.with });
    }
    return "";
  }
  const blocked = conflict(next);
  function confirm() {
    const latest = applyCartProposal(readCart(run.id), proposal);
    const reason = conflict(latest);
    if (reason) { setConfirmationError(reason); return; }
    cart.replace(latest);
    onDone("确认购物车修改：" + summary + "。");
  }
  const name = (id: string) => proposal.names?.[id] ?? run.daily_plan?.lines.find(l => l.sku_id === id)?.name ?? id;
  const price = (id: string) => before.lines.find(l => l.line.sku_id === id)?.costCents;
  const rows = [
    ...(proposal.remove ?? []).map(id => ({ id: `remove:${id}`, text: `移除 ${name(id)}`, cents: price(id), struck: true })),
    ...(proposal.restore ?? []).map(id => ({ id: `restore:${id}`, text: `放回 ${name(id)}`, cents: undefined, struck: false })),
    ...Object.entries(proposal.quantity ?? {}).map(([id, n]) => ({ id: `qty:${id}`, text: `${name(id)} 改为 ${n} 份`, cents: undefined, struck: false })),
    ...(proposal.days ? [{ id: "days", text: `订购周期改为 ${proposal.days} 天`, cents: undefined, struck: false }] : []),
  ];
  const summary = rows.map(r => r.text).join("，");
  return <div className="cart-proposal">
    <ul>{rows.map(r => <li key={r.id}><span>{r.text}</span>{r.cents != null && <s>{money(r.cents)}</s>}</li>)}</ul>
    {!blocked && !confirmationError && <p className="cart-proposal-total"><span>合计</span><span>{money(before.totalCents)}{before.days !== after.days ? ` / ${before.days} 天` : ""} → <strong>{money(after.totalCents)}</strong>{` / ${after.days} 天`}</span></p>}
    <p className="fine-print">只改这次的购物车，推荐方案本身不变，随时可以改回来。</p>
    {(blocked || confirmationError) && <p role="alert">{blocked || confirmationError}</p>}
    <div className="actions">
      <button className="button primary" disabled={disabled || Boolean(blocked)} onClick={confirm}>确认修改</button>
      <button className="button ghost" disabled={disabled} onClick={() => onDone("先不改购物车。")}>先不改</button>
    </div>
  </div>;
}

export function describeUpdates(updates: Record<string, unknown>, config: Config): string {
  return Object.entries(updates).map(([id, value]) => {
    const field = config.fields.fields.find(f => f.id === id);
    return field ? `${field.label}：${fieldValue(field, value)}` : id;
  }).join("；");
}
