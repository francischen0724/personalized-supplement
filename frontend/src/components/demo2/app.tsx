"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Leaf, RefreshCw, Send } from "lucide-react";
import { api, ApiError, newRequestId } from "@/lib/api";
import { fieldLabel, fieldValue, visibleTurns, type ConfigResponse, type IntakeField, type IntakeView, type SavedAction } from "@/lib/demo2";
import { useLocale } from "@/lib/i18n";
import { WorkspaceBar } from "../workspace-bar";
import { PackGlyph } from "../art";
import { FieldEditor } from "./field-editor";
import { PlanCard } from "./plan";
import { IntakeProgress } from "./progress";
import { Demo2Report } from "./report";
import { useCart } from "@/lib/cart";
import { ModuleForm } from "./module-form";

const SESSION = "abl.demo2.session";
const ACTION = "abl.demo2.action";
const DRAFT = "abl.demo2.draft";

export function Demo2App({ onHome = () => {}, onBusyChange, autoStart = false, initialMode }: {
  onHome?: () => void; onSwitch?: () => void; onBusyChange?: (busy: boolean) => void; autoStart?: boolean; initialMode?: "chat" | "standard";
}) {
  const { locale, s } = useLocale();
  const [configuration, setConfiguration] = useState<ConfigResponse | null>(null);
  const [view, setView] = useState<IntakeView | null>(null);
  const current = useRef<IntakeView | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastAction, setLastAction] = useState<SavedAction | null>(null);
  const [editor, setEditor] = useState<string | null>(null);
  const [moreField, setMoreField] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [mode, setMode] = useState<"chat" | "standard">(initialMode || "chat");
  useEffect(() => { setMode(initialMode || (sessionStorage.getItem("abl.demo2.mode") === "standard" ? "standard" : "chat")); }, [initialMode]);
  useEffect(() => { sessionStorage.setItem("abl.demo2.mode", mode); }, [mode]);
  const starting = useRef(false);
  const scroll = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const txt = (zh: string, en: string) => locale === "zh" ? zh : en;
  function adopt(next: IntakeView) {
    current.current = next; setView(next); localStorage.setItem(SESSION, next.id);
  }
  useEffect(() => { if (view?.id) setReportOpen(sessionStorage.getItem(`abl.demo2.report.${view.id}`) === "open"); }, [view?.id]);
  useEffect(() => { if (view?.id) sessionStorage.setItem(`abl.demo2.report.${view.id}`, reportOpen ? "open" : "closed"); }, [reportOpen, view?.id]);
  useEffect(() => { if (reportOpen) document.getElementById("intake-personal-report")?.scrollIntoView?.({ block: "start" }); }, [reportOpen]);
  function setAction(action: SavedAction | null) {
    setLastAction(action);
    if (action) sessionStorage.setItem(ACTION, JSON.stringify(action));
    else sessionStorage.removeItem(ACTION);
  }
  function updateDraft(text: string) { setDraft(text); sessionStorage.setItem(DRAFT, text); }
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        setDraft(sessionStorage.getItem(DRAFT) || "");
        try {
          const action = sessionStorage.getItem(ACTION);
          if (action) {
            setLastAction(JSON.parse(action));
            setError("上次操作的结果尚未核实，请重试同一次操作。 / The previous action is unverified. Retry the same action.");
          }
        } catch { sessionStorage.removeItem(ACTION); }
        const config = await api<ConfigResponse>("/api/demo2/config");
        if (!active) return;
        setConfiguration(config);
        const id = localStorage.getItem(SESSION);
        if (id) {
          try { const saved = await api<IntakeView>(`/api/demo2/sessions/${id}`); if (active) adopt(saved); }
          catch (e) { if (e instanceof ApiError && e.status === 404) localStorage.removeItem(SESSION); else throw e; }
        }
      } catch { if (active) setError("暂时无法连接，请同步重试。 / Unable to connect. Please retry."); }
      finally { if (active) setLoading(false); }
    }
    void init(); return () => { active = false; };
  }, []);
  useEffect(() => {
    if (reportOpen) scroll.current?.scrollTo?.({ top: scroll.current.scrollHeight, behavior: "smooth" });
    else bottom.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [view?.turns.length, view?.question?.id, busy, reportOpen]);
  useEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false); }, [busy, onBusyChange]);
  useEffect(() => {
    if (autoStart && !loading && configuration && !view && !error && !lastAction && !starting.current) {
      starting.current = true;
      void start().catch(() => {});
    }
  }, [autoStart, loading, configuration, view, error, lastAction]);
  useEffect(() => { document.querySelector(".d2-editor")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" }); }, [editor]);

  async function execute(action: SavedAction): Promise<IntakeView> {
    if (locked.current) throw new Error("busy");
    locked.current = true; setBusy(true); setError(""); setAction(action);
    try {
      const next = await api<IntakeView>(action.path, action.method, action.body);
      adopt(next); setAction(null); return next;
    } catch (e) {
      const uncertain = e instanceof ApiError && (e.uncertain || e.code === "EXTRACTION_IN_PROGRESS");
      if (!uncertain) setAction(null);
      if (e instanceof ApiError && e.status === 409 && current.current) {
        try { adopt(await api<IntakeView>(`/api/demo2/sessions/${current.current.id}`)); } catch { /* original error remains visible */ }
      }
      setError(e instanceof ApiError && locale === "zh" ? e.message : txt("这次没有完成，请重试。", "The action did not complete. Sync or retry; your input is retained."));
      throw e;
    } finally { locked.current = false; setBusy(false); }
  }
  function command(suffix: string, body: Record<string, unknown> = {}, method = "POST", state = current.current!) {
    return execute({ path: `/api/demo2/sessions/${state.id}${suffix}`, method, body: {
      request_id: newRequestId(), base_profile_version: state.profile.version, ...body,
    } });
  }
  async function start() {
    await execute({ path: "/api/demo2/sessions", method: "POST", body: { request_id: newRequestId() } });
    setEditor(null); setMoreField(""); updateDraft(""); setReportOpen(false); setCartOpen(false);
  }
  async function sync() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError("");
    try {
      setConfiguration(await api<ConfigResponse>("/api/demo2/config"));
      if (current.current) adopt(await api<IntakeView>(`/api/demo2/sessions/${current.current.id}`));
    } catch { setError(txt("连接未恢复，输入仍保留。", "Still unable to connect. Your input is retained.")); }
    finally { locked.current = false; setBusy(false); }
  }
  async function discard() {
    const state = current.current!;
    if (!state.pending_input) return state;
    return command("/discard", { input_request_id: state.pending_input.request_id }, "POST", state);
  }
  async function send(text = draft) {
    if (!text.trim() || busy || !current.current) return;
    let state = current.current;
    if (state.pending_input?.status === "failed") state = await discard();
    const next = await command("/messages", { text, question_id: state.question?.id || null }, "POST", state);
    if (!next.pending_input) updateDraft("");

  }
  async function retryInput() {
    if (lastAction) {
      const next = await execute(lastAction);
      if (!next.pending_input && lastAction.path.endsWith("/messages")) updateDraft("");
      return;
    }
    const state = current.current!;
    const pending = state.pending_input;
    const turn = state.turns.find(t => t.id === pending?.request_id);
    if (!pending || !turn) return;
    if (pending.status === "failed") await send(turn.text);
    else await execute({ path: `/api/demo2/sessions/${state.id}/messages`, method: "POST", body: {
      request_id: pending.request_id, base_profile_version: state.profile.version,
      question_id: state.question?.id || null, text: turn.text,
    } });
  }
  const attempt = (work: Promise<unknown>) => { void work.catch(() => {}); };
  const config = view?.config || configuration?.config;
  const fields = config?.fields || [];
  const profileFields = view?.profile.fields || {};
  const saved = Object.entries(profileFields).filter(([, v]) => v.status === "known");
  const unresolved = Object.entries(profileFields).filter(([, v]) => v.status !== "known");
  const blocked = busy || Boolean(view?.configuration_changed) || Boolean(view?.pending_input) || Boolean(lastAction);
  const editedField = fields.find(f => f.id === editor);
  function statusText(id: string) {
    const skipped = view?.skipped[id];
    if (skipped === "declined") return txt("不愿提供 · 已跳过", "Declined · Skipped");
    if (skipped === "unknown") return txt("不清楚 · 已跳过", "Unknown · Skipped");
    if (skipped) return txt("两次未明确 · 已跳过", "Unclear twice · Skipped");
    return txt("待澄清", "Needs clarification");
  }
  function row(field: IntakeField, value: unknown, pending = false) {
    return <button className={`d2-profile-row ${pending ? "pending" : ""}`} key={field.id} disabled={blocked}
      aria-label={`${fieldLabel(field, locale)} ${pending ? statusText(field.id) : fieldValue(field, value, locale)} ${txt("修改", "Edit")}`}
      onClick={() => { setEditor(field.id); continueChat(); }}>
      <span>{fieldLabel(field, locale)}</span><strong>{pending ? statusText(field.id) : fieldValue(field, value, locale)}</strong>
      <span className="d2-edit-hint">{txt("修改", "Edit")}</span>
    </button>;
  }
  const activePlan = !blocked ? view?.plan : null;
  const cart = useCart(activePlan?.id);
  const turns = view ? visibleTurns(view) : [];
  const skippedMissing = view?.missing_fields.filter(id => view.skipped[id]) || [];
  const questionKey = (q: IntakeView["question"] | undefined) => q ? JSON.stringify(q) : "";
  function pastQuestion(q: IntakeView["question"] | undefined) {
    return q ? <div className="chat-assistant-history"><span className="message-avatar" aria-hidden="true"><Leaf size={21}/></span><p>{q.text[locale]}</p></div> : null;
  }
  const products = (activePlan?.products || []) as { id: string; name: { zh: string; en: string }; daily_demo_units: number }[];
  const opening = !view?.turns.length && !editor;
  function openPlan() {
    if (!view || busy) return;
    setReportOpen(true);
    if (!view.plan && !blocked) attempt(command("/plan"));
    else document.getElementById("intake-personal-report")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }
  function openCart() { openPlan(); setCartOpen(true); }
  function continueChat() {
    setCartOpen(false); setReportOpen(false); setMode("chat");
    requestAnimationFrame(() => {
      document.getElementById("advisor-dialog")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      document.getElementById("advisor-message")?.focus({ preventScroll: true });
    });
  }
  const info = <div className="intake-info">
    <p className="helper">{txt("明确的信息已直接保存，点击即可修改。聊天与标准填写共用这份资料。", "Clear information saves directly. Chat and the standard form share this profile.")}</p>
    <dl className="known-answers">{fields.filter(f => profileFields[f.id]).map(f => <div key={f.id}><dt>{fieldLabel(f, locale)}</dt><dd>{row(f, profileFields[f.id].value, profileFields[f.id].status !== "known")}</dd></div>)}</dl>
    {!saved.length && !unresolved.length && <p className="muted">{s("noAnswers")}</p>}
    {view && <><label htmlFor="d2-add-field">{txt("补充其他信息（可选）", "Add other information (optional)")}</label>
      <select id="d2-add-field" value={moreField} disabled={blocked} onChange={e => setMoreField(e.target.value)}>
        <option value="">{txt("选择要补充的内容", "Choose a field")}</option>{config?.domains.map(d => <optgroup key={d.id} label={d.name[locale]}>
          {fields.filter(f => f.domain === d.id).map(f => <option key={f.id} value={f.id}>{fieldLabel(f, locale)}</option>)}</optgroup>)}
      </select>
      <button className="text-button" disabled={blocked || !moreField} onClick={() => setEditor(moreField)}>{txt("填写所选信息", "Enter selected information")}</button>
      <button className="button secondary small" disabled={blocked} onClick={() => attempt(start())}>{txt("开始新的对话", "Start a new conversation")}</button></>}
  </div>;
  return <div className="advisor-workspace persona-intake intake-v2">
    <WorkspaceBar title={reportOpen ? s("report") : mode === "standard" ? s("titleQuiz") : s("titleChat")} switchLabel={mode === "standard" ? s("switchToChat") : s("switchToQuiz")} disabled={busy || !!lastAction} showReport={!!view}
      pack={{ count: products.filter(p => !cart.state.skipped.includes(p.id)).length, onOpen: openCart }} onHome={onHome} onSwitch={() => { setMode(mode === "chat" ? "standard" : "chat"); setReportOpen(false); setCartOpen(false); }} onReport={openPlan} info={info}/>
    {view && <div className="intake-session-actions"><span>{txt("聊天与标准填写共用进度 · 可随时切换", "Chat and form share progress · Switch anytime")}</span><button className="text-button" disabled={busy || !!lastAction} onClick={() => attempt(start())}><RefreshCw size={14}/>{txt("重新开始评估 · 写入", "Restart assessment · Write")}</button></div>}
    {error && <div className="global-error" role="alert"><p>{error}</p>
      {lastAction ? <button className="button secondary small" onClick={() => attempt(retryInput())} disabled={busy}>{txt("重试同一次操作", "Retry same action")}</button>
        : <button className="text-button" onClick={() => void sync()} disabled={busy}><RefreshCw size={15}/>{txt("重新连接 / 同步进度", "Reconnect / sync progress")}</button>}</div>}
    {view?.configuration_changed && <div className="notice amber">{txt("模拟规则已更新。可沿用已保存资料进入新版评估；原会话和历史方案保留。", "Simulation rules changed. Continue in a new assessment with your saved information; the original conversation and plans remain available.")}
      <button className="text-button" disabled={busy || !!lastAction || !!view.pending_input} onClick={() => attempt(command("/continue-latest"))}>{txt("沿用资料进入新版评估 · 写入", "Continue with saved information · Write")}</button></div>}
    {reportOpen && view && <Demo2Report view={view} plan={activePlan || null} locale={locale} disabled={blocked} cartOpen={cartOpen}
      onCloseCart={() => setCartOpen(false)} onChat={continueChat} onEdit={id => { setEditor(id); continueChat(); }} onGenerate={() => attempt(command("/plan"))}/>}
    {view && <div hidden={reportOpen || mode !== "standard"}><ModuleForm key={view.id} view={view} locale={locale} disabled={blocked} onSave={(updates, skipped) => command("/profile", { updates, skipped_fields: skipped }, "PATCH")} onReport={openPlan}/></div>}
    <div hidden={reportOpen || mode === "standard"} className="advisor-layout chat-layout assessment-only guided-assessment">
      <section className="advisor-conversation" aria-label={txt("营养评估对话", "Nutrition assessment chat")} id="advisor-dialog">
        <IntakeProgress view={view} locale={locale}/>
        <div className={'conversation-scroll' + (opening ? ' opening-conversation' : '')} ref={scroll}>
          <div className="conversation-content" aria-live="polite" aria-busy={busy}>
            {loading ? <p role="status">{txt("正在恢复进度…", "Restoring progress…")}</p> : <>
              <div className="advisor-intro"><span className="message-avatar"><Leaf size={22}/></span><p>{txt("你好，我们聊聊你的日常吧。想到什么都可以说，记下的信息也能随时修改。", "Hi, let’s talk about your everyday routine. Share whatever comes to mind; you can edit saved information anytime.")}</p></div>
              {!view ? <button className="button primary" disabled={busy || !configuration || !!lastAction} onClick={() => attempt(start())}>{txt("开始对话 · 写入", "Start conversation · Write")}<ArrowRight size={17}/></button> : <>
                <div className="advisor-history" aria-label={txt("聊天记录", "Conversation history")}>{turns.map((turn, index) => <article className="chat-turn" key={turn.id}>
                  {turn.asked_question && questionKey(turn.asked_question) !== questionKey(turns[index - 1]?.question) && pastQuestion(turn.asked_question)}
                  <div className="chat-user-message">{turn.display_text?.[locale] || turn.text}</div>
                  <div className="chat-assistant-history"><span className="message-avatar" aria-hidden="true"><Leaf size={21}/></span><div><p>{turn.reply[locale]}</p>
                    {!!turn.saved_fields?.length && <p className="intake-saved">{turn.saved_fields.map(id => { const f = fields.find(f => f.id === id); return f ? <span key={id}><Check size={12}/>{fieldLabel(f, locale)}</span> : null; })}</p>}
                    {turn.status === "discarded" && <small>{txt("已放弃本次整理，未写入画像", "Discarded; not saved to your profile")}</small>}
                  </div></div>
                  {turn.question && !turn.reply[locale].includes(turn.question.text[locale]) &&
                    !(index === turns.length - 1 && !editedField && !view.pending_input && questionKey(turn.question) === questionKey(view.question)) && pastQuestion(turn.question)}
                </article>)}</div>
                {view.status === "review" && view.question && !view.pending_input && <p className="notice subtle">{txt("目前暂不自动新增补剂，但可以继续整理资料。下面先补充尚未明确的信息；完成后仍需专业确认。", "No supplements will be added automatically, but we can keep collecting information. Continue below; professional review will still be needed.")}</p>}
                {editedField ? <section className="intake-editor-panel" aria-label={txt("修改我的信息", "Edit my information")}>
                  <FieldEditor key={editedField.id + "-" + view.profile.version} field={editedField} value={profileFields[editedField.id]?.value} locale={locale} disabled={blocked}
                    onClose={() => setEditor(null)} onSave={async value => { await command("/profile", { updates: { [editedField.id]: value } }, "PATCH"); setEditor(null); }}/>
                </section> : !view.pending_input && view.question && <section className="chat-assistant-message" aria-label={txt("当前对话", "Current question")}>
                  <span className="message-avatar" aria-hidden="true"><Leaf size={21}/></span><div className="message-body">
                    <h2 className="revealed-question">{view.question.text[locale]}</h2>
                    {view.question.field_ids.length === 1 && (() => { const f = fields.find(f => f.id === view.question!.field_ids[0]);
                      return f?.value_type === "enum" ? <div className="chat-options">{Object.entries((locale === "zh" ? f.options : f.options_en) || {}).map(([key, label]) =>
                        <button key={key} disabled={blocked} onClick={() => attempt(command("/profile", { updates: { [f.id]: key } }, "PATCH"))}>{label}</button>)}</div> : null;
                    })()}
                    <div className="intake-question-actions">
                      <button className="text-button" disabled={blocked} onClick={() => attempt(command("/skip", { question_id: view.question!.id, reason: "unknown" }))}>{txt("不清楚", "I don't know")}</button>
                      <button className="text-button" disabled={blocked} onClick={() => attempt(command("/skip", { question_id: view.question!.id, reason: "declined" }))}>{txt("暂不提供", "Prefer not to say")}</button>
                      <button className="text-button" disabled={blocked} onClick={() => setEditor(view.question!.field_ids[0])}>{txt("直接填写", "Enter directly")}</button>
                    </div>
                  </div>
                </section>}
                {!view.question && !view.pending_input && !activePlan && <p className="notice subtle">{view.status === "review" ? txt("已记录需要专业确认的情况，可以查看本次整理。", "Professional review is needed. You can view the overview.") : view.status === "ready" ? txt("目前需要的信息已经齐了，可以查看初步方案。", "The required information is complete. You can view the initial plan.") : txt("已停止重复提问，可以查看已知信息和未明确项。", "Repeated questions have stopped. View what is known and unresolved.")}</p>}
                {!view.pending_input && skippedMissing.length > 0 && <details className="intake-history" open={!view.question}>
                  <summary>{txt(`已跳过的信息（${skippedMissing.length} 项）`, `Skipped information (${skippedMissing.length})`)}</summary>
                  <p>{txt("已跳过的信息不会重复询问，也不代表已确认没有风险。你仍可在聊天中补充，或在“我的信息”修改。", "Skipped information will not be asked repeatedly and does not mean a risk has been ruled out. You can add it in chat or edit My information.")}</p>
                  <ul>{skippedMissing.map(id => <li key={id}>{fieldLabel(fields.find(f => f.id === id)!, locale)} · {statusText(id)}</li>)}</ul>
                  {view.status === "review" && <p>{txt("“需要专业确认”是当前模拟规则对方案的限制，不表示你还必须回答这些已跳过的问题。可以查看当前整理摘要。", "Professional review is a restriction on the simulated plan, not a requirement to answer skipped questions. You can view the current overview.")}</p>}
                </details>}
                {!activePlan && view.history.length > 0 && <p className="notice stale">{view.pending_input || lastAction ? txt("这条消息仍待处理，完成后将同步当前方案。", "This input is pending. The current plan will be synchronized afterwards.") : txt("画像已更新，旧方案仅保留在历史中。可以继续补充资料，或按当前信息重新生成。", "Your profile changed. The old plan is kept in history. Continue adding information, or regenerate using the current profile.")}</p>}
                {activePlan && !reportOpen && <div id="intake-current-plan"><p>{activePlan.status === "ready" ? txt("方案已整理好，你可以继续聊，也可以查看报告。", "Your plan is ready. Keep chatting or view your report.") : activePlan.summary[locale]}</p><button className="button secondary" onClick={openPlan}>{txt("查看报告", "View report")}</button></div>}
                {view.history.filter(p => p.id !== activePlan?.id).length > 0 && <details className="intake-history"><summary>{txt("历史方案", "Previous plans")}</summary>
                  {view.history.filter(p => p.id !== activePlan?.id).slice().reverse().map(p => <PlanCard key={p.id} plan={p} config={view.config} locale={locale} sessionId={view.id} historical/>)}</details>}
              </>}
            </>}
            {busy && <p className="guided-thinking" role="status"><span/>{txt("正在整理你的信息…", "Organizing your information…")}</p>}
            <div ref={bottom}/>
          </div>
        </div>
        {view && <section className="advisor-composer" aria-label={txt("自由对话输入", "Chat input")}><div className="composer-inner">
          {view.pending_input && <div className="guided-recovery"><p>{view.pending_input.status === "processing" ? txt("这段话仍在整理中，可同步查看进度。", "This input is still processing. Sync to check progress.") : txt("这段话还未写入。可以重试、改写后发送，或放弃后手动填写。", "This input is not saved. Retry, rephrase, or discard and enter fields directly.")}</p>
            <div className="actions"><button className="text-button" disabled={busy} onClick={() => attempt(retryInput())}>{txt("重试整理", "Retry")}</button>
              <button className="text-button" disabled={busy} onClick={() => attempt(discard())}>{txt("放弃本次整理", "Discard input")}</button>
              <button className="text-button" disabled={busy} onClick={() => void sync()}>{txt("同步进度", "Sync progress")}</button></div></div>}
          <form className="composer-input-row" onSubmit={e => { e.preventDefault(); attempt(send()); }}>
            <label className="sr-only" htmlFor="advisor-message">{txt("描述你的情况", "Describe your situation")}</label>
            <textarea id="advisor-message" value={draft} maxLength={12000} rows={1} onChange={e => updateDraft(e.target.value)}
              disabled={busy || view.configuration_changed || view.pending_input?.status === "processing" || !!lastAction || !!editor}
              placeholder={txt("回答问题，或一次说说你的目标、饮食和日常…", "Answer the question, or tell me about your goals, diet and routine…")}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !editor) { e.preventDefault(); attempt(send()); } }}/>
            <button type="submit" className="composer-send" disabled={busy || !draft.trim() || view.configuration_changed || view.pending_input?.status === "processing" || !!lastAction || !!editor}
              aria-label={txt("发送并记录", "Send and save")}><Send size={21}/></button>
          </form>
          <div className="composer-footer"><p className="composer-data-note">{txt("发送即记录 · 可随时修改", "Send to save · Edit anytime")}</p>
            <button className="text-button" disabled={blocked || !!editor} onClick={openPlan}>{activePlan ? txt("查看当前方案", "View current plan") : txt("查看初步方案 · 写入", "Create initial plan · Write")}<ArrowRight size={14}/></button>
          </div>
          <details className="advisor-mode-notice"><summary>{txt("关于演示与数据", "Demo and data")}</summary><p>{config?.policy[locale]}</p>
            <p>{(view.provider || configuration?.provider) === "mock" ? txt("当前为离线示例模式，仅支持预设示例或直接填写。", "Offline mode supports the sample text or direct field entry.") : txt("描述会发送给外部 AI 服务进行整理，请使用虚构资料体验。", "Text is sent to an external AI service. Use fictional information for this demo.")}</p>
            <button className="text-button" disabled={busy} onClick={() => void sync()}>{txt("同步进度", "Sync progress")}</button>
            {configuration?.examples.map(example => <button className="text-button" key={example.id} disabled={busy || !!editor} onClick={() => updateDraft(example.text)}>{example.label[locale]}</button>)}
          </details>
        </div></section>}
      </section>
      {!reportOpen && <aside className="pack-progress" aria-label={txt("你的每日营养包", "Your daily pack")}>
        <div className="pack-progress-head"><PackGlyph size={52} fill="#FFFFFF"/><div><h2>{s("packTitle")}</h2><p>{activePlan ? txt("根据本次已记录的信息", "Based on your saved information") : txt("随着了解，逐步准备", "Taking shape as we learn")}</p></div></div>
        {activePlan ? <div className="intake-pack-result"><p>{activePlan.summary[locale]}</p>
          {products.map(product => <div key={product.id} className="intake-pack-item"><strong>{product.name[locale]}</strong><small>{txt("模拟商品 · 非实际服用建议", "Fictional product · Not dosing advice")}</small></div>)}
          {activePlan.status === "ready" && <div className="intake-pack-total"><span>{txt("30天模拟金额", "30-day fictional cost")}</span><strong>¥{(activePlan.total_cents / 100).toFixed(2)}</strong></div>}
          <button className="button primary full" disabled={blocked} onClick={openPlan}>{txt("查看方案与依据", "View plan and basis")}<ArrowRight size={16}/></button>
          <button className="text-button" disabled={blocked} onClick={() => attempt(command("/plan"))}>{txt("重新生成方案", "Regenerate plan")}</button>
        </div> : <><IntakeProgress view={view} locale={locale} sidebar/>
          {view && <button className="button primary full pack-progress-open" disabled={blocked || !!editor} onClick={openPlan}>{txt("查看初步方案", "View initial plan")}<ArrowRight size={16}/></button>}
          <p className="pack-progress-note">{txt("仅按当前信息生成模拟整理；未明确的信息不会视为没有风险。", "A simulation based on current information. Unknown information is never treated as no risk.")}</p>
        </>}
      </aside>}
    </div>
  </div>;
}
