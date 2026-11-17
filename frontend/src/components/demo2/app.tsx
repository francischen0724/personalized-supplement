"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, Check, ChevronDown, CircleHelp, LoaderCircle, MessageCircle, RefreshCw, SlidersHorizontal, X } from "lucide-react";
import { api, ApiError, newRequestId } from "@/lib/api";
import { fieldLabel, fieldValue, visibleTurns, type ConfigResponse, type IntakeField, type IntakeView, type Locale, type SavedAction } from "@/lib/demo2";
import { FieldEditor } from "./field-editor";
import { PlanCard } from "./plan";

const SESSION = "abl.demo2.session";
const ACTION = "abl.demo2.action";
const DRAFT = "abl.demo2.draft";

export function Demo2App() {
  const [locale, setLocale] = useState<Locale>("zh");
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
  const [showProfile, setShowProfile] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const txt = (zh: string, en: string) => locale === "zh" ? zh : en;
  function adopt(next: IntakeView) {
    current.current = next; setView(next); localStorage.setItem(SESSION, next.id);
  }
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
        const savedLocale = localStorage.getItem("abl.demo2.locale");
        if (savedLocale === "en") setLocale("en");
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
  useEffect(() => { bottom.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" }); }, [view?.turns.length, view?.question?.id, busy]);
  useEffect(() => { document.documentElement.lang = locale === "zh" ? "zh-CN" : "en"; }, [locale]);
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
    setEditor(null); setShowProfile(false);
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
      onClick={() => { setEditor(field.id); setShowProfile(true); }}>
      <span>{fieldLabel(field, locale)}</span><strong>{pending ? statusText(field.id) : fieldValue(field, value, locale)}</strong>
      <span className="d2-edit-hint">{txt("修改", "Edit")}</span>
    </button>;
  }
  return <main className="d2-root">
    <header className="d2-header"><a href="/demo2" className="d2-brand" aria-label="ABL Demo 2.0">ABL<span>nutrition, considered.</span></a>
      <div className="d2-header-center"><span className="d2-dot" />{txt("营养对话", "Nutrition conversation")}<span className="d2-badge">DEMO 2.0</span></div>
      <nav><button onClick={() => { const next = locale === "zh" ? "en" : "zh"; setLocale(next); localStorage.setItem("abl.demo2.locale", next); }} aria-label={txt("切换为英文", "Switch to Chinese")}>{locale === "zh" ? "EN" : "中文"}</button>
        <a href="/">{txt("原版演示", "Classic demo")} ↗</a></nav>
    </header>
    <div className="d2-workspace">
      <div className="d2-toolbar"><div><div className="d2-eyebrow">{txt("你的日常，是了解你的开始", "YOUR ROUTINE IS OUR STARTING POINT")}</div><h1>{txt("一次说完，慢慢补齐。", "Your story, at your pace.")}</h1></div>
        <div className="d2-actions">{view && <button className="d2-mobile-profile" onClick={() => setShowProfile(!showProfile)}><SlidersHorizontal size={16} />{txt("我的信息", "My information")} <span>{saved.length}</span></button>}
          <button onClick={() => void sync()} disabled={busy} title={txt("同步进度", "Sync progress")}><RefreshCw size={15} /><span>{txt("同步", "Sync")}</span></button>
          {view && <button onClick={() => attempt(start())} disabled={busy || !!lastAction}>{txt("新评估 · 写入", "New · Write")}</button>}</div>
      </div>
      {error && <div className="d2-alert" role="alert"><span>{error}</span>{lastAction && <button onClick={() => attempt(retryInput())} disabled={busy}>{txt("重试同一次操作", "Retry same action")}</button>}</div>}
      {view?.configuration_changed && <div className="d2-alert">{txt("规则配置已更新。历史信息仍可查看，请开始新评估体验新规则。", "The configuration has changed. History is readable; start a new assessment to use the new rules.")}</div>}
      <div className="d2-grid">
        <section className="d2-chat" aria-label={txt("营养评估对话", "Nutrition assessment chat")}>
          <div className="d2-chat-top"><MessageCircle size={18}/><strong>{txt("和 ABL 聊聊", "Talk with ABL")}</strong><span>{txt("文字体验", "Text experience")}</span></div>
          <div className="d2-messages" aria-live="polite" aria-busy={busy}>
            <div className="d2-intro"><div className="d2-orbit" aria-hidden="true"><span>abl.</span></div><h2>{txt("不用从一张长问卷开始。", "No long form to begin with.")}</h2>
              <p>{txt("说说你的目标、饮食和日常。明确的信息发送即保存，你随时可以修改；只对没说清楚的地方补问。", "Tell us about your goals, diet and routine. Clear information saves when you send it, and you can edit it anytime. We only clarify what is unclear.")}</p>
              <div className="d2-pills"><span><Check size={13}/>{txt("一句话，多项记录", "Multiple fields at once")}</span><span><Check size={13}/>{txt("不重复确认", "No routine confirmations")}</span><span><Check size={13}/>{txt("最多两次澄清", "At most two attempts")}</span></div>
            </div>
            {loading ? <p className="d2-loading"><LoaderCircle className="d2-spin" size={20}/>{txt("正在恢复进度…", "Restoring progress…")}</p> : !view ? <div className="d2-start"><button className="d2-primary" disabled={busy || !configuration || !!lastAction} onClick={() => attempt(start())}>{txt("开始对话 · 写入", "Start conversation · Write")}<ArrowRight size={17}/></button><small>{txt("这是一份模拟评估，不提供诊断或真实服用剂量。", "A simulated assessment, without diagnoses or actual dosing instructions.")}</small></div> : <>
              {visibleTurns(view).map(turn => <div className="d2-turn" key={turn.id}>
                <div className="d2-user"><small>{txt("你", "You")}</small><p>{turn.text}</p></div>
                <div className={`d2-assistant ${turn.status === "failed" ? "failed" : ""}`}><span className="d2-avatar">a</span><div><small>ABL</small><p>{turn.reply[locale]}</p>
                  {(turn.saved_fields || []).length > 0 && <div className="d2-saved-chips">{(turn.saved_fields || []).map(id => { const f = fields.find(f => f.id === id); return f ? <span key={id}><Check size={12}/>{fieldLabel(f, locale)}</span> : null; })}</div>}
                  {turn.status === "discarded" && <small>{txt("已放弃本次整理，未写入画像", "Discarded; not saved to your profile")}</small>}
                </div></div>
              </div>)}
              {!view.pending_input && view.question && <div className="d2-question" key={`${view.question.id}-${view.profile.version}`}>
                <div className="d2-eyebrow">{view.question.clarification ? txt("再说明一下就好", "A LITTLE CLARIFICATION") : txt("接下来，只补这一点", "JUST THE NEXT RELEVANT QUESTION")}</div>
                <h3>{view.question.text[locale]}</h3>
                {view.question.field_ids.length === 1 && (() => { const f = fields.find(f => f.id === view.question!.field_ids[0]);
                  return f?.value_type === "enum" ? <div className="d2-options">{Object.entries((locale === "zh" ? f.options : f.options_en) || {}).map(([key, label]) =>
                    <button key={key} disabled={blocked} onClick={() => attempt(command("/profile", { updates: { [f.id]: key } }, "PATCH"))}>{label}<Check size={12}/></button>)}</div> : null;
                })()}
                <div className="d2-question-actions"><button disabled={blocked} onClick={() => attempt(command("/skip", { question_id: view.question!.id, reason: "unknown" }))}>{txt("不清楚", "I don't know")}</button><button disabled={blocked} onClick={() => attempt(command("/skip", { question_id: view.question!.id, reason: "declined" }))}>{txt("暂不提供", "Prefer not to say")}</button>
                  <button disabled={blocked} onClick={() => { setEditor(view.question!.field_ids[0]); setShowProfile(true); }}>{txt("直接填写 · 写入", "Enter directly · Write")}</button></div>
                <small>{txt("选项点击即保存；跳过的内容保持未知，不计为已完成。", "Selections save immediately. Skipped information stays unknown and is not complete.")}</small>
              </div>}
              {!view.question && !view.pending_input && !view.plan && <div className="d2-note">{view.status === "review" ? txt("已记录需要专业确认的情况，可以查看本次整理。", "A situation needing professional review was recorded. You can view the overview.") : view.status === "ready" ? txt("目前需要的信息已经齐了，可以查看初步方案。", "The currently required information is complete. You can view the initial plan.") : txt("已停止重复提问，可以查看已知信息和未明确项。", "Repeated questions have stopped. View what is known and unresolved.")}</div>}
              {view.plan && <PlanCard plan={view.plan} config={view.config} locale={locale} sessionId={view.id}/>}
              {view.history.filter(p => p.id !== view.plan?.id).length > 0 && <details className="d2-history"><summary>{txt("历史方案", "Previous plans")} <ChevronDown size={14}/></summary>
                {view.history.filter(p => p.id !== view.plan?.id).slice().reverse().map(p => <PlanCard key={p.id} plan={p} config={view.config} locale={locale} sessionId={view.id} historical/>)}</details>}
            </>}
            <div ref={bottom}/>
          </div>
          {view && <div className="d2-composer-area">
            {view.pending_input && <div className="d2-pending"><p>{view.pending_input.status === "processing" ? txt("这段话仍在整理中，可同步查看进度。", "This input is still processing. Sync to check progress.") : txt("这段话还未写入。可以重试、改写后发送，或放弃后手动填写。", "This input is not saved. Retry, rephrase, or discard it and enter fields manually.")}</p>
              <div className="d2-actions"><button disabled={busy} onClick={() => attempt(retryInput())}>{txt("重试整理", "Retry")}</button><button disabled={busy} onClick={() => attempt(discard())}>{txt("放弃本次整理", "Discard input")}</button></div></div>}
            <form className="d2-composer" onSubmit={e => { e.preventDefault(); attempt(send()); }}><label className="d2-sr" htmlFor="d2-message">{txt("描述你的情况", "Describe your situation")}</label>
              <textarea id="d2-message" value={draft} maxLength={12000} rows={3} onChange={e => updateDraft(e.target.value)} disabled={busy || view.configuration_changed || view.pending_input?.status === "processing" || !!lastAction}
                placeholder={txt("例如：我28岁，平时纯素，想了解B12，每月预算200元…", "For example: I'm 28, vegan, interested in B12, with a CNY 200 monthly budget…")}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); attempt(send()); } }}/>
              <button type="submit" className="d2-send" disabled={busy || !draft.trim() || view.configuration_changed || view.pending_input?.status === "processing" || !!lastAction} aria-label={txt("发送并记录", "Send and save")}>{busy ? <LoaderCircle className="d2-spin" size={20}/> : <ArrowUp size={21}/>}</button></form>
            <div className="d2-composer-meta"><span>{txt("发送即记录 · 可随时修改", "Send to save · Edit anytime")}</span><button className="d2-link" disabled={blocked} onClick={() => attempt(command("/plan"))}>{view.plan ? txt("重新生成 · 写入", "Regenerate · Write") : txt("查看初步方案 · 写入", "Create initial plan · Write")}<ArrowRight size={14}/></button></div>
            {configuration?.examples && <details className="d2-examples"><summary>{txt("试试虚构示例", "Try a fictional example")}</summary><div>{configuration.examples.map(example => <button key={example.id} disabled={busy} onClick={() => updateDraft(example.text)}>{example.label[locale]}</button>)}</div></details>}
          </div>}
        </section>
        <aside className={`d2-sidebar ${showProfile ? "open" : ""}`} aria-label={txt("我的信息", "My information")}>
          <div className="d2-side-top"><SlidersHorizontal size={18}/><h2>{txt("我的信息", "My information")}</h2><button className="d2-mobile-profile" onClick={() => setShowProfile(false)} aria-label={txt("关闭信息栏", "Close information")}><X size={18}/></button></div>
          <p className="d2-side-lead">{txt("这里显示已保存的信息。点击即可修改，无需再确认一遍。", "Saved information appears here. Click to edit, without another confirmation step.")}</p>
          <div className="d2-stats"><div><strong>{saved.length.toString().padStart(2, "0")}</strong><span>{txt("已记录", "Saved")}</span></div><div><strong>{unresolved.length.toString().padStart(2, "0")}</strong><span>{txt("未明确 / 已跳过", "Unresolved / skipped")}</span></div></div>
          {editedField && view && <FieldEditor key={`${editedField.id}-${view.profile.version}`} field={editedField} value={profileFields[editedField.id]?.value} locale={locale} disabled={blocked}
            onClose={() => setEditor(null)} onSave={async value => { await command("/profile", { updates: { [editedField.id]: value } }, "PATCH"); setEditor(null); }}/>}
          <div className="d2-profile-list">{config?.domains.map(domain => {
            const entries = fields.filter(f => f.domain === domain.id && profileFields[f.id]);
            return entries.length ? <section key={domain.id}><h3>{domain.name[locale]}</h3>{entries.map(f => row(f, profileFields[f.id].value, profileFields[f.id].status !== "known"))}</section> : null;
          })}{!saved.length && !unresolved.length && <div className="d2-empty"><span>✧</span><p>{txt("从你的第一句话开始，\n慢慢认识你的日常。", "Your first message starts\na clearer picture of your routine.")}</p></div>}</div>
          {view && <div className="d2-add"><label htmlFor="d2-add-field">{txt("补充其他信息（可选）", "Add other information (optional)")}</label><select id="d2-add-field" value={moreField} disabled={blocked} onChange={e => { setMoreField(e.target.value); if (e.target.value) setEditor(e.target.value); }}><option value="">{txt("选择要补充的内容", "Choose a field")}</option>{config?.domains.map(d => <optgroup key={d.id} label={d.name[locale]}>{fields.filter(f => f.domain === d.id).map(f => <option key={f.id} value={f.id}>{fieldLabel(f, locale)}</option>)}</optgroup>)}</select></div>}
          <div className="d2-simulation"><CircleHelp size={17}/><div><strong>{txt("关于这次演示", "About this demo")}</strong><p>{config?.policy[locale]}</p>{(view?.provider || configuration?.provider) === "mock" && <p>{txt("当前为离线示例模式：支持示例文字与直接填写。自由表达需连接语言服务。", "Offline example mode: use the sample text or enter fields directly. Free-form language requires a connected model.")}</p>}</div></div>
        </aside>
      </div>
    </div>
    <footer className="d2-page-footer"><span>ABL · {txt("从日常开始了解营养", "Nutrition starts with your everyday")}</span><span>{txt("模拟流程 · 可修改 · 可跳过", "Simulation · Editable · Skippable")}</span></footer>
  </main>;
}
