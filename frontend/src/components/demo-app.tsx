"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ClipboardList, Leaf, MessageCircle, RefreshCw, ShieldCheck } from "lucide-react";
import type { LabelIdentity } from "./label-scan";
import { useDemo } from "@/lib/use-demo";
import { useAnswer } from "@/lib/use-answer";
import { chatAnswer } from "@/lib/chat-answer";
import { mergeAnswers, readConversation, recordTurn, saveConversation } from "@/lib/conversation";
import { assessmentScreen, currentRun } from "@/lib/view";
import { fieldValue, reviewCopy } from "@/lib/display";
import type { ActiveQuestion, Audit, FormValue, Health, SessionView } from "@/lib/types";
import demos from "@/lib/demo-data.json";
import { Arrow, Busy, DataNotice, Eyebrow, ProfileSummary } from "./shared";
import { StandardQuestionnaire } from "./standard-questionnaire";
import { QuestionAssistant } from "./question-assistant";
import { GuidedAssessment } from "./guided-assessment";
import { setSpeechProvider, stopReading } from "@/lib/speech";
import { intakeBatchText, isFreeTextBatch, wellnessAnswerLabel, wellnessOf, type Wellness, type WellnessQuestion, type WellnessValue } from "@/lib/wellness";
import { NutritionReport } from "./nutrition-report";
import { WorkspaceBar } from "./workspace-bar";
import { HomeView } from "./home";
import { Checkout } from "./checkout";
import { cartSummary, snapshotPack, useCart, type PackSnapshot } from "@/lib/cart";
import { LanguageSwitch, LocaleProvider, useLocale } from "@/lib/i18n";
import { ConfirmationCard } from "./confirmation";
import { ConversationalConflict } from "./intake-message";
import { ProfileEditor } from "./profile-editor";
import { AdvisorComposer, AdvisorHistory, AdvisorModeNotice, AdvisorQuestion, AdvisorResponseCard, AdvisorResult, AdvisorSidebar, describeUpdates, type Conversation } from "./advisor";

type Mode = "home" | "describe" | "assessment" | "edit" | "fallback-edit" | "report" | "chat" | "checkout";


function Fallback({ session, health, disabled, onManual, onRetry, onDiscard }: { session: SessionView; health: Health; disabled: boolean; onManual: () => void; onRetry: () => void; onDiscard: () => void }) {
  return <section className="surface state-card"><div className="icon-bubble amber"><RefreshCw size={28}/></div><Eyebrow>换一种方式，继续了解</Eyebrow><h1>暂时无法自动整理这段描述。</h1><p className="lead">这段描述尚未写入你的画像。你可以手动补充、重新尝试，或放弃这段描述。</p>
    {health.language_provider === "mock" && <div className="notice subtle">Mock 仅匹配预设示例；其他描述可以通过结构化测评录入。</div>}
    <div className="actions"><button className="button primary" disabled={disabled} onClick={onManual}>继续结构化测评<Arrow/></button><button className="button secondary" disabled={disabled} onClick={onRetry}>重新尝试</button><button className="button ghost" disabled={disabled} onClick={onDiscard}>放弃这段描述</button></div><details className="technical-reason"><summary>查看演示状态</summary><code>{session.input_review?.reason_code}</code></details>
  </section>;
}

export function DemoApp() {
  return <LocaleProvider><DemoWorkspace/></LocaleProvider>;
}

function DemoWorkspace() {
  const { s, t } = useLocale();
  const demo = useDemo();
  const answer = useAnswer(demo.refresh);
  const { session, config, health, busy, uncertain, error } = demo;
  useEffect(() => { setSpeechProvider(health?.speech_provider); }, [health?.speech_provider]);
  // Shown under the question in the standard questionnaire instead of the page banner.
  const answerProblem = ["ANSWER_CONTRADICTS", "CORE_REQUIRED"].includes(demo.errorCode) ? error : "";
  const [mode, setMode] = useState<Mode>("home");
  // Reading stops when the page or the assessment changes.
  useEffect(() => () => stopReading(), [session?.assessment.session_id, mode]);
  const [text, setText] = useState("");
  const [wellnessAdvance, setWellnessAdvance] = useState(0);
  const [namesQuestion, setNamesQuestion] = useState<string>();
  const [animatedReplyId, setAnimatedReplyId] = useState<string>();
  const [readingMessage, setReadingMessage] = useState(false);
  const [outgoing, setOutgoing] = useState<{ text: string; prompt?: string }>();
  const [chatError, setChatError] = useState("");
  const [entryMode, setEntryMode] = useState<"ai" | "standard">("ai");
  const [questionContext, setQuestionContext] = useState<ActiveQuestion>();
  const [localError, setLocalError] = useState("");
  const [seeding, setSeeding] = useState(false);
  const [retryingInput, setRetryingInput] = useState(false);
  const retryingRef = useRef(false);
  const [audit, setAudit] = useState<Audit>();
  const [reviewSummary, setReviewSummary] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLDivElement>(null);
  const [conversation, setConversation] = useState<Conversation>();
  const restoredStream = Boolean(session?.advisor_turns?.some(t => t.status === "streaming"));
  const disabled = busy || uncertain || seeding || retryingInput || readingMessage || answer.busy || restoredStream;
  const screen = session ? assessmentScreen(session) : undefined;
  const run = session && !uncertain ? currentRun(session, demo.runs) : undefined;
  const prior = [...demo.runs].reverse().find(r => !r.is_current);
  const showPlan = Boolean(run);
  const cart = useCart(run?.id);
  const cartContext = run ? { cart_run_id: run.id, cart_added: cart.state.added.map(p => p.sku_id), cart_skipped: cart.state.skipped } : {};
  const packCount = cartSummary(run, cart.state).kept.length;
  const [cartRequest, setCartRequest] = useState(0);
  const opening = mode === "assessment" && screen === "question" && conversation?.origin === "new" && !conversation.turns.length && !outgoing;
  const chatBlocked = session?.configuration_changed ? "配置已变化，请开始新的评估。"
    : mode === "edit" || mode === "fallback-edit" ? "请先保存或取消上面的修改。"
    : screen === "confirmation" ? "请先处理上面的资料差异，再继续聊。"
    : screen === "fallback" ? "请先重试、手动处理或放弃这段描述。"
    : screen === "processing" ? "正在理解，稍后继续。"
    : screen === "incomplete" ? "点击上方继续测评后，可以接着聊。"
    : session?.advisor_reply?.kind === "budget" ? "请先确认或保留原预算。" : undefined;
  const currentField = mode === "assessment" && screen === "question" ? config?.fields.fields.find(f => f.id === session?.active_question?.feature_id) : undefined;
  const enteringNames = Boolean(currentField && namesQuestion === session?.active_question?.instance_id);
  const route = `${mode}:${session?.assessment.next_action.action}:${session?.active_question?.instance_id}:${session?.pending_proposal?.id}:${run?.id}:${session?.advisor_reply?.id}`;
  useEffect(() => {
    if (!demo.linkedSession) return;
    // Opening the demo's address shows the home page ("继续上次评估" is there); a link
    // with ?session= (reload, shared link) reopens the page the user was on.
    if (!demo.linkedFromUrl) { setMode("home"); return; }
    try { const saved = sessionStorage.getItem(`abl-page-${session?.assessment.session_id}`); setMode(saved === "report" || saved === "chat" ? saved : saved === "checkout" ? "report" : "assessment"); }
    catch { setMode("assessment"); }
  }, [demo.linkedSession]);
  useEffect(() => {
    if (mode === "home") { window.scrollTo({ top: 0, behavior: "instant" }); return; }
    const active = activeRef.current;
    if (!active) return;
    active.focus({ preventScroll: true });
    if (chatRef.current) {
      window.scrollTo({ top: 0, behavior: "instant" });
      const lastReply = conversation?.turns.at(-1)?.reply;
      const target = lastReply && lastReply.id === session?.advisor_reply?.id
        ? chatRef.current.querySelector<HTMLElement>(".chat-turn:last-child .chat-assistant-history:last-child") || active : active;
      chatRef.current.scrollTo({ top: conversation?.turns.length || (window.innerWidth < 1000 && screen === "question") ? target.offsetTop - (window.innerWidth < 1000 ? 16 : 100) : 0, behavior: "instant" });
    } else if (conversation?.turns.length) active.scrollIntoView({ block: "start", behavior: "instant" });
  }, [route, mode, entryMode, conversation?.sessionId, conversation?.turns.length, outgoing?.text]);
  useEffect(() => { setAudit(undefined); }, [session]);
  useEffect(() => { setChatError(""); }, [session?.active_question?.instance_id]);
  useEffect(() => {
    if (!session) return;
    try { setEntryMode(localStorage.getItem(`abl-entry-${session.assessment.session_id}`) === "standard" ? "standard" : "ai"); } catch { /* Default to the AI entry. */ }
  }, [session?.assessment.session_id]);

  useEffect(() => {
    if (!session) return;
    const id = session.assessment.session_id;
    setConversation(previous => previous?.sessionId === id ? previous : readConversation(id) || { sessionId: id, origin: "restored", turns: [] });
  }, [session?.assessment.session_id]);
  useEffect(() => { if (conversation) saveConversation(conversation); }, [conversation]);
  useEffect(() => {
    if (!session?.advisor_turns?.length) return;
    const id = session.assessment.session_id;
    setConversation(previous => mergeAnswers(previous?.sessionId === id ? previous : readConversation(id) || { sessionId: id, origin: "restored", turns: [] }, session.advisor_turns!));
  }, [session?.assessment.session_id, session?.advisor_turns]);

  function rememberEntry(id: string, value: "ai" | "standard") {
    setEntryMode(value);
    try { localStorage.setItem(`abl-entry-${id}`, value); } catch { /* Optional UI preference only. */ }
  }
  async function continueAfterConfirmation(fresh?: SessionView) {
    if (!fresh) return;
    if (!wellnessOf(fresh)?.complete) { go("assessment"); return; }
    go(assessmentScreen(fresh) === "review" ? "report" : "assessment");
    if (assessmentScreen(fresh) === "ready" && !fresh.current_run_id) {
      const generated = await demo.command("/recommendations", {}, "POST", fresh);
      if (generated) go("report");
    }
  }

  async function openReport() {
    if (!session || disabled) return;
    // Grouped intake can build the first pack once the key questions are answered.
    const survey = wellnessOf(session);
    if (screen === "ready" && (survey?.complete || survey?.intake?.primary_complete) && !session.current_run_id) {
      const generated = await demo.command("/recommendations");
      if (!generated) return;
    }
    go("report");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  async function answerWellness(q: WellnessQuestion, value: WellnessValue, survey: Wellness) {
    const message = wellnessAnswerLabel(q, value);
    setOutgoing({ text: message, prompt: q.text });
    try {
      const fresh = await demo.command("/wellness/answers", { question_id: q.id, value, schema_version: survey.schema_version, base_wellness_revision: survey.revision });
      if (fresh) record(fresh, message, q.text, "message", false, q.id, undefined, false, survey.intake ? t("noted") : undefined);
      return fresh;
    } finally { setOutgoing(undefined); }
  }
  /** One tap for several asked questions ("以上都没有"); each is saved as its own answer. */
  async function answerMany(questions: WellnessQuestion[], value: WellnessValue, survey: Wellness) {
    if (disabled) return;
    let current = survey;
    const label = questions.length ? wellnessAnswerLabel(questions[0], value) : "";
    setOutgoing({ text: label });
    try {
      let fresh: SessionView | undefined;
      for (const question of questions) {
        const target = current.questions.find(item => item.id === question.id);
        if (!target || target.id in current.answers) continue;
        // Each save moves the profile version on: send the next one from the latest session.
        fresh = await demo.command("/wellness/answers", { question_id: target.id, value, schema_version: current.schema_version, base_wellness_revision: current.revision }, "POST", fresh ?? session);
        if (!fresh) return;
        current = wellnessOf(fresh)!;
      }
      if (fresh) { record(fresh, label, undefined, "message", false, undefined, undefined, false, t("notedNone")); setWellnessAdvance(v => v + 1); }
    } finally { setOutgoing(undefined); }
  }
  async function sendWellness(q: WellnessQuestion, survey: Wellness) {
    if (disabled || !text.trim()) return;
    answer.clearError(); setReadingMessage(true);
    const message = text;
    // Grouped intake: the text may answer every question in the group, and more.
    const group = isFreeTextBatch(survey.intake?.batch) ? survey.intake!.batch! : undefined;
    // The opening greeting stays in the history as the Advisor's first message.
    const prompt = group ? (group.kind === "opening" ? t("openingGreeting") : undefined) : q.text;
    setOutgoing({ text: message, prompt });
    try {
      const failedCallId = session?.input_review?.status === "fallback" ? session.input_review.call_id : undefined;
      const released = failedCallId ? await demo.command("/extract-profile/discard", { call_id: failedCallId }) : session;
      if (!released) return;
      const fresh = await demo.command("/advisor", { ...cartContext, text: message, interaction_mode: "conversation", wellness_question_id: group ? group.anchor_id : q.id, base_wellness_revision: wellnessOf(released)!.revision, ...(group ? { wellness_batch: true } : {}) }, "POST", released);
      if (!fresh) return;
      setOutgoing(undefined);
      const resumePrompt = !group && fresh.advisor_reply?.kind === "profile" && Boolean(fresh.advisor_reply.wellness_question_id && fresh.advisor_reply.wellness_question_id !== q.id);
      record(fresh, message, prompt, "message", true, wellnessOf(fresh)!.revision !== survey.revision ? fresh.advisor_reply?.wellness_question_id || q.id : undefined, failedCallId, resumePrompt); setText("");
      if (wellnessOf(fresh)!.revision !== survey.revision || fresh.advisor_reply?.kind === "profile") setWellnessAdvance(v => v + 1);
      if (fresh.advisor_reply?.can_stream) await answer.start(fresh);
    } finally { setReadingMessage(false); setOutgoing(undefined); }
  }

  // Grouped intake after the key questions: a plain Advisor message (plan, budget,
  // current supplements); the reply may stream or propose a budget to confirm.
  async function sendFree(said?: string) {
    const message = said ?? text;
    if (disabled || !message.trim()) return;
    answer.clearError(); setReadingMessage(true);
    setOutgoing({ text: message });
    try {
      const fresh = await demo.command("/advisor", { ...cartContext, text: message, interaction_mode: "conversation" });
      if (!fresh) return;
      setOutgoing(undefined);
      record(fresh, message, undefined, "message", true); if (said === undefined) setText("");
      if (fresh.advisor_reply?.can_stream) await answer.start(fresh);
    } finally { setReadingMessage(false); setOutgoing(undefined); }
  }
  // A cart change from chat was applied (or declined) in the browser: clear the card.
  function cartDone(id: string, message: string) {
    void send("/advisor/dismiss", { reply_id: id }, "POST", message);
  }
  // Demo label photos: what the user already takes goes into the profile (a confirmed
  // edit), then the pack is rebuilt; overlapping products drop out by the existing rule.
  const [labelNote, setLabelNote] = useState<string>();
  const [labelBefore, setLabelBefore] = useState<PackSnapshot>();
  async function confirmLabels(label: LabelIdentity) {
    if (!session || disabled) return;
    const before = snapshotPack(run);
    const updated = await demo.command("/label-confirm", label);
    if (!updated) return;
    if (before && updated.current_run_id === before.runId) return;
    const generated = assessmentScreen(updated) === "ready" ? await demo.command("/recommendations", {}, "POST", updated) : undefined;
    if (generated?.current_run_id) setLabelBefore(before);
    setLabelNote(generated?.current_run_id
      ? "已记下你在吃的补剂，营养包已重新配置：和它重复的商品不再选，空位可能换成其他候选。"
      : "已记下你在吃的补剂，可以在报告里重新生成营养包。");
  }
  function openConnector(target: "labels" | "wearable") {
    go("report");
    window.setTimeout(() => document.getElementById(target === "labels" ? "label-scan" : "wearable-portrait")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  }
  async function selectStyle(style: string) {
    if (disabled) return;
    const fresh = await demo.command("/wellness/style", { style });
    if (fresh) setWellnessAdvance(v => v + 1);
  }
  async function selectTopic(topic: string | null) {
    if (disabled || !session) return;
    const label = wellnessOf(session)?.intake?.refine?.topics.find(t => t.id === topic)?.label;
    const fresh = await demo.command("/wellness/refine", { topic });
    if (!fresh) return;
    setWellnessAdvance(v => v + 1);
    if (label) {
      record(fresh, `想聊聊：${label}`, undefined, "message", true);
      if (fresh.advisor_reply?.can_stream) await answer.start(fresh);
    }
  }
  // The standard questionnaire picks a topic without a chat reply, and "不想回答"
  // follows the same rule as the chat (optional questions only).
  async function selectFormTopic(topic: string | null) {
    if (disabled || !session) return;
    const fresh = await demo.command("/wellness/refine", { topic });
    if (fresh) setWellnessAdvance(v => v + 1);
  }
  async function declineWellness(q: WellnessQuestion) {
    const survey = session ? wellnessOf(session) : undefined;
    if (disabled || !survey) return;
    const fresh = await demo.command("/wellness/decline", { question_id: q.id, schema_version: survey.schema_version, base_wellness_revision: survey.revision });
    if (fresh) setWellnessAdvance(v => v + 1);
  }
  // Before the first pack the limits are only kept; the Advisor says so and asks on.
  async function confirmBudget(id: string) {
    if (!session) return;
    if (session.current_run_id) { await send("/advisor/confirm", { reply_id: id }, "POST", "确认预算修改并更新方案。"); return; }
    const fresh = await demo.command("/advisor/confirm", { reply_id: id });
    if (!fresh) return;
    record(fresh, "确认预算，生成营养包时按这个配置。", undefined, "message", true);
    setWellnessAdvance(v => v + 1);
    if (fresh.advisor_reply?.can_stream) await answer.start(fresh);
  }
  async function undoChanges() {
    if (disabled || !session?.advisor_reply) return;
    const fresh = await demo.command("/advisor/undo", { reply_id: session.advisor_reply.id });
    if (!fresh) return;
    record(fresh, "撤销刚才的修改。", undefined, "message", true); setWellnessAdvance(v => v + 1);
    if (fresh.advisor_reply?.can_stream) await answer.start(fresh);
  }

  function record(fresh: SessionView, message: string, prompt?: string, kind: "message" | "action" = "action", includeReply = false, questionId?: string, replacesFailedCallId?: string, resumePrompt = false, ack?: string) {
    const sessionId = fresh.assessment.session_id;
    const reply = includeReply && !fresh.input_review ? fresh.advisor_reply : ack ? { id: crypto.randomUUID(), message: ack } : undefined;
    if (reply) setAnimatedReplyId(reply.id);
    setConversation(previous => recordTurn(previous?.sessionId === sessionId ? previous : { sessionId, origin: "restored", turns: [] }, {
      id: crypto.randomUUID(), text: message, prompt, questionId, resumePrompt, kind, failedCallId: fresh.input_review?.call_id,
      ...(reply ? { sourceReplyId: reply.id, reply: { id: reply.id, text: reply.message } } : {}),
      profileVersion: fresh.assessment.profile.version, runId: fresh.current_run_id || undefined,
    }, replacesFailedCallId));
  }
  async function send(suffix: string, payload: object = {}, method = "POST", message: string, prompt?: string) {
    if (suffix === "/answers") setOutgoing({ text: message, prompt });
    try {
      const fresh = await demo.command(suffix, payload, method);
      setOutgoing(undefined);
      if (fresh) { record(fresh, message, prompt, suffix === "/advisor" || suffix === "/answers" || suffix === "/profile/confirm" ? "message" : "action", suffix === "/advisor"); if (suffix === "/answers" && entryMode === "ai") await continueAfterConfirmation(fresh); }
      return fresh;
    } finally { setOutgoing(undefined); }
  }
  function go(next: Mode) {
    if (next === "home") setAnimatedReplyId(undefined);
    try { if (session) sessionStorage.setItem(`abl-page-${session.assessment.session_id}`, next); } catch { /* Optional page preference. */ }
    if (next !== "report") setCartRequest(0);
    demo.clearError(); setLocalError(""); setMode(next);
  }
  // The pack is the cart and lives in the report; open the report, then bring the pack into view.
  async function openPack() {
    if (mode !== "report") await openReport();
    setCartRequest(n => n + 1);
  }
  async function begin(entry: "describe" | "assessment", experience: "ai" | "standard" = "ai") {
    const fresh = await demo.create();
    if (fresh) { rememberEntry(fresh.assessment.session_id, experience); setConversation({ sessionId: fresh.assessment.session_id, origin: "new", turns: [] }); setText(""); setQuestionContext(undefined); setReviewSummary(false); go(entry); }
  }
  async function extract(question = questionContext) {
    answer.clearError();
    setReadingMessage(true);
    setOutgoing({ text, prompt: question?.text });
    try {
      const message = text;
      const fresh = await demo.command("/advisor", { ...cartContext, text: message, interaction_mode: entryMode === "ai" ? "conversation" : "review", ...(question ? { question_instance_id: question.instance_id } : {}) });
      if (fresh) {
        setOutgoing(undefined);
        record(fresh, message, question?.text, "message", true);
        setText(""); setQuestionContext(undefined); go(mode === "chat" ? "chat" : "assessment");
        if (fresh.advisor_reply?.can_stream) {
          setAnimatedReplyId(undefined);
          await answer.start(fresh);
        } else if (entryMode === "ai") await continueAfterConfirmation(fresh);
      }
    } finally { setReadingMessage(false); setOutgoing(undefined); }
  }
  function answerQuestion(action: string, value?: FormValue, rawAnswer?: string) {
    if (!session?.active_question || !config) return;
    const question = session.active_question;
    return send("/answers", { question_instance_id: question.instance_id, question_id: question.question_id, action, ...(action === "answer" ? { value } : {}) }, "POST", action === "answer" ? rawAnswer ?? fieldValue(config.fields.fields.find(f => f.id === question.feature_id)!, value) : action === "unknown" ? "不确定" : "暂不回答", question.text);
  }
  async function submitChat() {
    if (disabled || chatBlocked) return;
    setLocalError("");
    setChatError("");
    if (currentField && session?.active_question) {
      const parsed = chatAnswer(text, currentField, session.active_question, enteringNames);
      if (parsed.kind === "invalid") { setChatError(parsed.message); return; }
      if (parsed.kind === "answer") {
        const fresh = await answerQuestion("answer", parsed.value, text.trim());
        if (fresh) { setText(""); setNamesQuestion(undefined); }
        return;
      }
    }
    await extract(screen === "question" ? session?.active_question || undefined : undefined);
  }
  function enterNames() {
    setNamesQuestion(session?.active_question?.instance_id); setText("");
    requestAnimationFrame(() => document.getElementById("advisor-message")?.focus());
  }
  async function retryExtraction() {
    if (!session?.input_review || retryingRef.current) return;
    retryingRef.current = true; setRetryingInput(true);
    setLocalError("");
    try {
      const history = await demo.audit();
      const review = session.input_review;
      const event = [...history.events].reverse().find(e => e.kind === "input_received" && e.payload.call_id === review.call_id);
      const raw = event?.payload.raw_text;
      if (typeof raw !== "string" || !raw.trim()) { setLocalError("未找到原始描述。可以手动填写，或放弃后重新输入。"); return; }
      const released = await demo.command("/extract-profile/discard", { call_id: review.call_id });
      if (released) {
        setText(raw); setQuestionContext(undefined);
        const question = event?.payload.question_instance_id;
        const wellnessId = event?.payload.wellness_question_id;
        const survey = wellnessOf(released);
        const retried = await demo.command(event?.payload.entry === "advisor" ? "/advisor" : "/extract-profile", { text: raw, ...(event?.payload.entry === "advisor" ? { ...cartContext, interaction_mode: event.payload.interaction_mode || "review" } : {}), ...(event?.payload.wellness_batch && isFreeTextBatch(survey?.intake?.batch) ? { wellness_question_id: survey!.intake!.batch!.anchor_id, base_wellness_revision: survey!.revision, wellness_batch: true } : typeof wellnessId === "string" ? { wellness_question_id: wellnessId, base_wellness_revision: survey?.revision } : typeof question === "string" && released.active_question?.instance_id === question ? { question_instance_id: question } : {}) }, "POST", released);
        if (retried && typeof wellnessId === "string") {
          record(retried, raw, survey?.questions.find(q => q.id === wellnessId)?.text, "message", true, wellnessOf(retried)?.revision !== survey?.revision ? retried.advisor_reply?.wellness_question_id || wellnessId : undefined, review.call_id); setText("");
          if (wellnessOf(retried)?.revision !== survey?.revision || retried.advisor_reply?.kind === "profile") setWellnessAdvance(v => v + 1);
          if (retried.advisor_reply?.can_stream) await answer.start(retried);
        } else if (retried && entryMode === "ai") await continueAfterConfirmation(retried);
      }
    } catch (err) { setLocalError((err as Error).message); }
    finally { retryingRef.current = false; setRetryingInput(false); }
  }
  async function loadPreset(preset: typeof demos.presets[number]) {
    if (disabled) return; setSeeding(true); setLocalError("");
    try {
      let fresh = await demo.create();
      if (!fresh) return;
      setConversation({ sessionId: fresh.assessment.session_id, origin: "preset", turns: [] });
      go("assessment");
      fresh = await demo.command("/profile", { updates: preset.updates, kind: "initial" }, "PATCH", fresh);
      if (fresh && preset.stop) await demo.command("/stop", {}, "POST", fresh);
    } finally { setSeeding(false); }
  }
  async function loadAudit() { try { setAudit(await demo.audit()); } catch (err) { setLocalError((err as Error).message); } }

  function renderQuestionAssistant(q: WellnessQuestion | undefined, survey: Wellness, submit?: (value: WellnessValue) => Promise<SessionView | undefined>, saving = false) {
    if (!session || !health) return null;
    // Grouped intake (chat only): the backend picks what to ask next. The anchor is the
    // first applicable asked question; an often-unclear question comes back on its own.
    const batch = submit ? survey.intake?.batch : undefined;
    if (batch) {
      const anchor = survey.questions.find(item => item.id === batch.anchor_id);
      if (anchor) {
        q = anchor;
        submit = async value => { const fresh = await answerWellness(anchor, value, survey); if (fresh) setWellnessAdvance(v => v + 1); return fresh; };
      }
    }
    const proposalQuestion = survey.questions.find(item => item.id === session.advisor_reply?.wellness_question_id) ?? q;
    const props = {
      question: q, session, health, conversation, live: answer.live, text,
      disabled: disabled || saving, thinking: readingMessage && !answer.busy,
      error: answer.error, onText: setText,
      onSend: () => { if (survey.intake?.primary_complete && !survey.intake.batch) void sendFree(); else if (q) void sendWellness(q, survey); },
      onAccept: async (value: WellnessValue) => { if (proposalQuestion) { const fresh = await answerWellness(proposalQuestion, value, survey); if (fresh) setWellnessAdvance(v => v + 1); } },
      onResolve: async (accept: string[]) => {
        const fresh = await demo.command("/advisor/resolve-conflicts", { reply_id: session.advisor_reply!.id, accept });
        if (fresh) {
          record(fresh, accept.length ? "按我选的更新。" : "保留原回答。", undefined, "message", true); setWellnessAdvance(v => v + 1);
          if (fresh.advisor_reply?.can_stream) await answer.start(fresh);
        }
      },
      onKeep: async () => {
        const fresh = await demo.command("/advisor/dismiss", { reply_id: session.advisor_reply!.id });
        if (fresh) { record(fresh, "保留原回答。", undefined, "message"); setWellnessAdvance(v => v + 1); }
      },
      onStop: answer.busy ? () => void answer.stop() : restoredStream ? () => void demo.command("/advisor/stream/cancel", { reply_id: session.advisor_turns!.find(t => t.status === "streaming")!.reply_id }) : undefined,
      onRetry: session.advisor_reply?.can_stream && (answer.error || session.advisor_turns?.filter(t => t.reply_id === session.advisor_reply!.id).at(-1)?.status === "interrupted") ? () => void answer.start(session) : undefined,
      recovery: session.input_review?.status === "fallback"
        ? submit ? <div className="guided-recovery" role="status"><p>这次回答还没有保存。你可以在下方重新说明，或重试。</p><div className="actions"><button className="text-button" disabled={disabled} onClick={() => void retryExtraction()}>重试</button><button className="text-button" disabled={disabled} onClick={() => void demo.command("/extract-profile/discard", { call_id: session.input_review!.call_id })}>继续当前问题</button></div></div> : <Fallback session={session} health={health} disabled={disabled} onManual={async () => { const fresh = await demo.command("/extract-profile/discard", { call_id: session.input_review!.call_id }); if (fresh) rememberEntry(session.assessment.session_id, "standard"); }} onRetry={() => void retryExtraction()} onDiscard={() => void demo.command("/extract-profile/discard", { call_id: session.input_review!.call_id })}/>
        : session.input_review ? <p role="status">正在整理回答。<button className="text-button" disabled={busy} onClick={() => void demo.command("/extract-profile/discard", { call_id: session.input_review!.call_id })}>取消整理</button></p> : undefined,
    };
    return submit ? <GuidedAssessment {...props} survey={survey} onAnswer={submit} onFinish={() => void openReport()} onOpenPack={() => void openPack()} onAnswerMany={(questions, value) => void answerMany(questions, value, survey)} onTopic={topic => void selectTopic(topic)} onStyle={style => void selectStyle(style)} onUndo={() => void undoChanges()} onConnector={openConnector} onNewAssessment={() => void begin("assessment", "ai")} outgoing={outgoing}
      onAsk={survey.intake?.primary_complete && (!survey.intake.batch || survey.intake.batch.kind === "free") ? said => void sendFree(said) : undefined}
      replyCard={<AdvisorResponseCard messageInHistory session={session} run={run} disabled={disabled} onCartDone={cartDone} onConfirm={id => void confirmBudget(id)} onDismiss={id => void send("/advisor/dismiss", { reply_id: id }, "POST", session.current_run_id ? "保留原预算。" : "先不设预算限制。")}/>}/> : <QuestionAssistant {...props}/>;
  }

  return <div className={mode === "home" ? "app-shell home-shell" : "app-shell"}><a className="skip-link" href="#main-content">跳转到主要内容</a><header className="site-header"><button className="brand" aria-label="ABL，返回首页" onClick={() => go("home")} disabled={disabled}><span className="brand-icon"><Leaf size={23}/></span><strong>ABL</strong><span className="brand-en">WELLNESS ADVISOR</span></button><div className="header-right"><span className="demo-badge"><span/>{s("demoBadge")}</span><a href="#about-demo">{s("aboutDemo")}<ArrowUpRight size={14}/></a><LanguageSwitch/></div></header>
    <main id="main-content" ref={mainRef} tabIndex={-1}>
      {((error && !answerProblem) || localError) && <div className="global-error" role="alert"><p>{error || localError}</p>{uncertain ? <><p className="helper">操作可能已到达服务端。重试将使用同一请求编号，避免重复执行。</p><button className="button secondary small" disabled={busy} onClick={async () => { const fresh = await demo.retry(); if (fresh) go("assessment"); }}>重试并确认操作</button></> : <button className="text-button" disabled={busy} onClick={() => { setLocalError(""); if (config && session) void demo.refresh(); else void demo.initialize(); }}><RefreshCw size={15}/>重新连接 / 同步进度</button>}</div>}
      {demo.loading ? <div className="loading-page"><Busy text="正在连接你的营养探索空间…"/></div> : !config || !health ? <section className="surface offline-card"><h1>暂时无法连接演示服务</h1><p className="lead">请确认后端服务已启动，然后重试。</p><button className="button primary" onClick={() => void demo.initialize()}>重新连接<RefreshCw size={17}/></button></section> : mode === "home" ? <>
        <HomeView disabled={disabled} hasSession={Boolean(session)} onStart={experience => void begin("assessment", experience)} onContinue={() => go("assessment")}/>
      </> : session ? <div className={mode === "report" || mode === "checkout" ? "report-workspace" : entryMode === "ai" ? "advisor-workspace persona-intake" : "standard-workspace standard-intake"}>
        <WorkspaceBar title={mode === "report" ? s("titleReport") : mode === "checkout" ? s("titleCheckout") : mode === "edit" || mode === "fallback-edit" ? s("titleEdit") : entryMode === "ai" ? s("titleChat") : s("titleQuiz")} switchLabel={entryMode === "ai" ? s("switchToQuiz") : s("switchToChat")} disabled={disabled} showReport={mode !== "report"} pack={{ count: packCount, onOpen: () => void openPack() }}
          onHome={() => go("home")} onSwitch={() => { rememberEntry(session.assessment.session_id, entryMode === "ai" ? "standard" : "ai"); go("assessment"); }} onReport={() => void openReport()}
          info={<>{wellnessOf(session) ? (wellnessOf(session)!.questions.some(q => q.id in wellnessOf(session)!.answers) ? <dl className="known-answers">{wellnessOf(session)!.questions.filter(q => q.id in wellnessOf(session)!.answers).map(q => <div key={q.id}><dt>{q.text}</dt><dd>{wellnessAnswerLabel(q, wellnessOf(session)!.answers[q.id])}</dd></div>)}</dl> : <p className="muted">{s("noAnswers")}</p>) : <ProfileSummary session={session} config={config}/>}<button className="button secondary small profile-edit" disabled={disabled} onClick={() => go("edit")}>{s("editInfo")}</button></>}/>
        {session.configuration_changed && <div className="notice amber">演示配置已变化。请返回首页开始新的评估，历史记录仍会保留。</div>}
        {mode === "checkout" ? <Checkout run={run} onBack={() => go("report")} onDone={() => go("home")}/>
        : mode === "report" ? <NutritionReport labelNote={labelNote} labelBefore={labelBefore} onConfirmLabels={ids => void confirmLabels(ids)} onRefine={topic => { go("assessment"); if (!wellnessOf(session)?.intake?.refine) return; if (entryMode === "standard") void selectFormTopic(topic); else { rememberEntry(session.assessment.session_id, "ai"); void selectTopic(topic); } }} onCheckout={() => go("checkout")} cartRequest={cartRequest} session={session} config={config} run={run} disabled={disabled} onChat={() => { rememberEntry(session.assessment.session_id, "ai"); go(wellnessOf(session)?.complete ? "chat" : "assessment"); }} onQuestionnaire={() => { rememberEntry(session.assessment.session_id, "standard"); go("assessment"); }} onEdit={() => go("edit")} onGenerate={() => void openReport()} onOptimize={constraints => void demo.command("/optimize", { constraints })}/>
        : mode === "assessment" && !session.pending_proposal && session.advisor_reply?.kind !== "budget" ? <StandardQuestionnaire key={session.assessment.session_id} session={session} disabled={disabled || Boolean(session.input_review) || session.advisor_reply?.proposed_wellness_value != null} advanceKey={wellnessAdvance} onAnswer={answerWellness} onFinish={() => void openReport()} onOpenPack={() => void openPack()} onTopic={topic => void selectFormTopic(topic)} onDecline={q => void declineWellness(q)} answerError={answerProblem}
          conversation={entryMode === "ai" ? renderQuestionAssistant : undefined}
          assistant={session.input_review || session.advisor_reply?.proposed_wellness_value != null ? (q, survey) => renderQuestionAssistant(q, survey) : undefined}/>
        : <div className={`advisor-layout chat-layout ${showPlan ? "" : "assessment-only"}`}><section className="advisor-conversation" aria-label="Advisor 对话" id="advisor-dialog">
          <div className="conversation-heading"><MessageCircle size={20}/><h2>{entryMode === "ai" ? "ABL Advisor" : "标准测评"}</h2><span className="pill neutral">资料由你确认</span></div>
          <div className={`conversation-scroll ${opening ? "opening-conversation" : ""}`} ref={chatRef}><div className="conversation-content">
            {entryMode === "ai" && <AdvisorHistory outgoing={outgoing} opening={opening} live={answer.live} animatedReplyId={animatedReplyId} conversation={conversation} sessionId={session.assessment.session_id}/>}
            {answer.error && <p role="alert" className="notice subtle">{answer.error}</p>}
            {answer.busy ? <button className="text-button" onClick={() => void answer.stop()}>停止生成</button>
              : restoredStream ? <button className="text-button" disabled={busy} onClick={() => void demo.command("/advisor/stream/cancel", { reply_id: session.advisor_turns!.find(t => t.status === "streaming")!.reply_id })}>停止未完成回答</button>
              : session.advisor_reply?.can_stream && (answer.error || session.advisor_turns?.filter(t => t.reply_id === session.advisor_reply!.id).at(-1)?.status === "interrupted") && <button className="text-button" disabled={disabled} onClick={() => void answer.start(session)}>重新生成回答</button>}
            <div className="active-advisor-card" ref={activeRef} tabIndex={-1}>
              {busy || seeding ? <div className="working-indicator" aria-live="polite"><Busy text={seeding ? "正在载入虚构演示资料…" : readingMessage ? "正在理解你的消息…" : mode === "describe" ? "正在整理你的描述…" : "正在同步你的选择…"}/></div> : null}
              <AdvisorResponseCard messageInHistory={conversation?.sessionId === session.assessment.session_id && conversation.turns.some(turn => turn.reply?.id === session.advisor_reply?.id)} session={session} run={run} onCartDone={cartDone} disabled={disabled} onConfirm={id => void confirmBudget(id)} onDismiss={id => void send("/advisor/dismiss", { reply_id: id }, "POST", session.current_run_id ? "保留原预算。" : "先不设预算限制。")}/>
              {outgoing ? null : mode === "describe" ? <section className="chat-assistant-message"><span className="message-avatar" aria-hidden="true"><Leaf size={21}/></span><div className="message-body"><h2>{questionContext?.text || "你希望先关注什么？"}</h2><p>{questionContext?.help_text || "可以在下方说说饮食、作息和目标，一次告诉我多项信息。明确的内容会直接记下，不清楚的地方我会继续问。"}</p><DataNotice health={health}/><button className="text-button" disabled={disabled} onClick={() => go("assessment")}>跟着问题逐步回答</button></div></section>
        : mode === "edit" || mode === "fallback-edit" ? <ProfileEditor key={`${mode}-${session.assessment.profile.version}`} session={session} config={config} disabled={disabled} fallback={mode === "fallback-edit"} onCancel={() => go("assessment")} onSave={async (updates, kind) => { const fresh = await send("/profile", { updates, kind, ...(mode === "fallback-edit" ? { resolve_input_id: session.input_review?.call_id } : {}) }, "PATCH", describeUpdates(updates, config), "修改个人资料"); await continueAfterConfirmation(fresh); }}/>
        : screen === "confirmation" ? entryMode === "ai" && Object.keys(session.pending_proposal!.conflicts || {}).length === Object.keys(session.pending_proposal!.update.fields).length ? <ConversationalConflict key={session.pending_proposal!.id} proposal={session.pending_proposal!} config={config} disabled={disabled} onConfirm={async (payload, message, prompt) => { const fresh = await send("/profile/confirm", payload, "POST", message, prompt); await continueAfterConfirmation(fresh); }}/>
        : <ConfirmationCard key={session.pending_proposal!.id} proposal={session.pending_proposal!} config={config} disabled={disabled} onConfirm={async payload => { const fresh = await send("/profile/confirm", payload, "POST", "确认这次整理的信息。"); await continueAfterConfirmation(fresh); }} onReject={() => void send("/profile/reject", { proposal_id: session.pending_proposal!.id }, "POST", "放弃这次候选资料。")}/>
        : screen === "fallback" ? <Fallback session={session} health={health} disabled={disabled} onManual={() => go("fallback-edit")} onRetry={() => void retryExtraction()} onDiscard={() => void send("/extract-profile/discard", { call_id: session.input_review!.call_id }, "POST", "放弃这段描述，继续评估。")}/>
        : screen === "processing" ? <section className="surface state-card"><Busy text="正在理解你的描述…"/><h1>正在整理，马上继续。</h1><p className="lead">页面会自动同步进度。你也可以放弃这次整理，再继续测评。</p><button className="button secondary" disabled={disabled} onClick={() => void send("/extract-profile/discard", { call_id: session.input_review!.call_id }, "POST", "放弃这段描述，继续评估。")}>放弃这次整理</button></section>
        // While a budget card is open, it is the only thing to answer.
        : screen === "question" && session.advisor_reply?.kind === "budget" ? null
        : screen === "question" ? <AdvisorQuestion opening={opening} key={session.active_question!.instance_id} question={session.active_question!} field={config.fields.fields.find(f => f.id === session.active_question!.feature_id)!} disabled={disabled} onAnswer={(action, value) => void answerQuestion(action, value)} onEnterNames={enterNames}/>
        : screen === "ready" && run ? <AdvisorResult key={run.id} run={run} session={session} disabled={disabled} onOptimize={constraints => void send("/optimize", { constraints }, "POST", `调整组合限制：预算 ${constraints.monthly_budget_cents == null ? "不限" : `¥${constraints.monthly_budget_cents / 100} / 30 天`}，最多 ${constraints.max_products} 种商品，每日单位上限 ${constraints.max_daily_demo_units ?? "不限"}。`)} onEdit={() => go("edit")}>
          <button className="button primary" disabled={disabled} onClick={() => void openReport()}>查看个人营养报告<Arrow/></button>
        </AdvisorResult>
        : screen === "ready" ? <section className="surface state-card"><div className="icon-bubble"><Check size={30}/></div><Eyebrow>准备好了</Eyebrow><h1>已了解这次配置所需的信息。</h1><p className="lead">现在可以生成你的生活方式提示和 Demo 营养组合。</p><div className="actions"><button className="button primary" disabled={disabled} onClick={() => void openReport()}>查看个人营养报告<Arrow/></button><button className="button ghost" disabled={disabled} onClick={() => go("edit")}>再检查一下信息</button></div></section>
        : screen === "review" ? <section className="surface state-card"><div className="icon-bubble amber"><ShieldCheck size={30}/></div><Eyebrow>需要专业人士进一步确认</Eyebrow><h1>当前情况超出本 Demo<br className="desktop-break"/>自动配置支持范围。</h1><p className="lead">此状态是演示范围检查，不代表你不能使用保健品，也不是医学禁忌判断。</p><ul className="review-reasons">{(session.assessment.review_reason_codes || []).map(code => <li key={code}>{reviewCopy[code] || "需要进一步的专业确认"}</li>)}</ul><p className="muted">如需继续了解实际补充方案，可携带你已确认的信息与医生或药师沟通。</p><div className="actions"><button className="button primary" disabled={disabled} onClick={() => setReviewSummary(true)}>查看沟通摘要<ClipboardList size={17}/></button><button className="button secondary" disabled={disabled} onClick={() => go("edit")}>更正我的信息</button></div>{reviewSummary && <div className="consult-summary"><ProfileSummary session={session} config={config} title="可供沟通的信息摘要"/><p className="fine-print">仅展示本次记录，尚未联系或预约任何专业人士。</p></div>}</section>
        : screen === "incomplete" ? <section className="surface state-card"><div className="icon-bubble"><ClipboardList size={29}/></div><Eyebrow>进度已保留</Eyebrow><h1>还需要一些信息，<br/>才能继续生成方案。</h1><p className="lead">未回答的内容会保持未知。你可以继续测评，或直接补充信息。</p>{(session.assessment.unresolved_safety_fields || []).length > 0 && <p className="notice subtle">待确认：{(session.assessment.unresolved_safety_fields || []).map(id => config.fields.fields.find(f => f.id === id)?.label || id).join("、")}</p>}<div className="actions"><button className="button primary" disabled={disabled} onClick={() => void send("/resume", {}, "POST", "继续测评。")}>继续测评<Arrow/></button><button className="button secondary" disabled={disabled} onClick={() => go("edit")}>补充我的信息</button></div></section>
        : <section className="surface"><h1>正在同步评估状态</h1><button className="button secondary" disabled={disabled} onClick={() => void demo.refresh()}>刷新进度</button></section>}
            </div>
          </div></div>{entryMode === "ai" && <AdvisorComposer voiceSessionId={session.assessment.session_id} health={health} text={text} error={chatError} onChange={value => { setText(value); setChatError(""); }} disabled={disabled} blockedReason={chatBlocked} field={currentField} enteringNames={enteringNames} onCancelNames={() => setNamesQuestion(undefined)} onSubmit={() => void submitChat()}/>}{entryMode !== "ai" && <AdvisorModeNotice health={health}/>}
        </section>{showPlan && <AdvisorSidebar session={session} config={config} run={run} prior={prior} uncertain={uncertain} disabled={disabled} onEdit={() => go("edit")} onCheckout={() => go("checkout")}/>}</div>}
      </div> : <section className="surface offline-card"><h1>先开始一次评估吧</h1><button className="button primary" onClick={() => go("home")}>返回首页</button></section>}
    </main>
    <footer id="about-demo"><div className="footer-top"><div><span className="footer-brand"><Leaf size={19}/>ABL</span><p>从日常出发，让每一个选择有据可循。</p></div><p className="demo-disclaimer">这是 Personalized Supplement A+ 产品演示。<br/>商品、价格及配置规则均为模拟，不构成诊断、治疗或实际服用建议。</p></div>
      <details className="demo-tools"><summary>演示信息<span>{health?.language_provider === "mock" ? "MOCK" : health?.language_provider || "未连接"} · {health?.release || "V0"}{health?.version ? ` ${health.version}` : ""}</span></summary><div className="demo-tool-content"><p>以下入口会创建独立评估并填入虚构资料，便于演示不同流程。</p><div className="preset-buttons">{demos.presets.map(p => <button className="button secondary small" key={p.id} disabled={disabled || !config} onClick={() => void loadPreset(p)}>{p.label}<ArrowUpRight size={13}/></button>)}</div>{session && <><button className="text-button" disabled={busy} onClick={() => void loadAudit()}>查看本次演示记录</button>{audit && <div className="audit-summary"><p>画像版本 {session.assessment.profile.version} · {audit.events.length} 条事件 · {audit.llm_calls.length} 次语言调用 · {demo.runs.length} 次配置</p><p>会话：{session.assessment.session_id}</p><p>状态：{session.assessment.status} / {session.assessment.next_action.reason_code}</p><p>仅浏览本地演示记录，不在此处展示原始健康描述。</p></div>}</>}</div></details><div className="footer-bottom"><span>© ABL · PERSONALIZED SUPPLEMENT</span><span>理解日常，理性选择。</span></div></footer>
  </div>;
}
