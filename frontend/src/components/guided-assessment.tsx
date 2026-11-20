"use client";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ArrowRight, Camera, Check, ChevronDown, Leaf, Send, Watch } from "lucide-react";
import type { SessionView } from "@/lib/types";
import { answerHint, intakeBatchText, intakeHint, isFreeTextBatch, optionToken, toggleChoice, toggleToken, wellnessAnswerLabel, type IntakeBatch, type IntakeQuestion, type Refine, type Wellness, type WellnessConflict, type WellnessQuestion, type WellnessValue } from "@/lib/wellness";
import { useLocale } from "@/lib/i18n";
import { AdvisorComposer, AdvisorHistory, ReadAloud } from "./advisor";
import { RevealedQuestion, TypedText } from "./intake-message";
import { PackProgress } from "./pack-progress";
import { StageTrack } from "./stage-track";
import type { QuestionAssistant } from "./question-assistant";

type Props = ComponentProps<typeof QuestionAssistant> & {
  survey: Wellness;
  onAnswer: (value: WellnessValue) => Promise<SessionView | undefined>;
  onFinish: () => void;
  onOpenPack?: () => void;
  /** Grouped intake: answer several asked questions with one tap ("以上都没有"). */
  onAnswerMany?: (questions: WellnessQuestion[], value: WellnessValue) => void;
  /** Grouped intake: settle every differing answer from one message together. */
  onResolve?: (accept: string[]) => void;
  /** After the first pack: pick an optional topic to talk about, or close it (null). */
  onTopic?: (topic: string | null) => void;
  /** Reply style: how many points per round and how long replies are. */
  onStyle?: (style: string) => void;
  /** Put back the answers the last message changed directly. */
  onUndo?: () => void;
  /** The last message looked like another person: start a new assessment. */
  onNewAssessment?: () => void;
  /** Next-stage entry points (demo): supplement label photos and wearable data. */
  onConnector?: (target: "labels" | "wearable") => void;
  /** A budget or cart card for the current Advisor reply (confirm / keep). */
  replyCard?: ReactNode;
  /** After the pack: send one of the suggested next steps as a message. */
  onAsk?: (text: string) => void;
  outgoing?: { text: string; prompt?: string };
};

/** Every answer in one message that differs from what was saved; the user picks per item. */
function ConflictCard({ conflicts, questions, disabled, onResolve }: { conflicts: WellnessConflict[]; questions: WellnessQuestion[]; disabled: boolean; onResolve: (accept: string[]) => void }) {
  const { s } = useLocale();
  const [choice, setChoice] = useState<Record<string, "new" | "old">>({});
  const rows = conflicts.flatMap(c => { const question = questions.find(item => item.id === c.question_id); return question ? [{ c, question }] : []; });
  const ready = rows.every(({ c }) => choice[c.question_id]);
  return <div className="guided-conflict" role="status">
    <p>{s("conflictIntro")}</p>
    <ul className="conflict-list">{rows.map(({ c, question }) => <li key={c.question_id}>
      <span className="intake-item">{question.text}</span>
      <div className="chat-options" role="group" aria-label={question.text}>
        <button aria-pressed={choice[c.question_id] === "new"} disabled={disabled} onClick={() => setChoice(v => ({ ...v, [c.question_id]: "new" }))}>{s("conflictNew")}{wellnessAnswerLabel(question, c.value)}</button>
        <button aria-pressed={choice[c.question_id] === "old"} disabled={disabled} onClick={() => setChoice(v => ({ ...v, [c.question_id]: "old" }))}>{s("conflictOld")}{wellnessAnswerLabel(question, c.previous)}</button>
      </div>
    </li>)}</ul>
    <button className="button primary small" disabled={disabled || !ready} onClick={() => onResolve(rows.filter(({ c }) => choice[c.question_id] === "new").map(({ c }) => c.question_id))}>{s("conflictConfirm")}</button>
  </div>;
}

/** The questions asked together this turn, with option hints so people know what to say. */
function IntakeGroup({ batch, disabled, onNone, text = "", onPick }: { batch: IntakeBatch; disabled: boolean; onNone?: () => void; text?: string; onPick?: (token: string) => void }) {
  // After the pack nothing is asked, except a question the last reply asked again.
  if (batch.kind === "free" && batch.questions.length === 0) return null;
  // The opening is one typed greeting (see GuidedAssessment), not a checklist of topics.
  if (batch.kind === "opening") return null;
  return <OptionsPanel batch={batch} disabled={disabled} onNone={onNone} text={text} onPick={onPick}/>;
}

/**
 * This round at a glance (A): what was just noted (✓ and the value) and what is still
 * open, one short line each with a hint. Not inputs: answering stays one sentence.
 */
function RoundChecklist({ batch, recorded }: { batch: IntakeBatch; recorded: { item: string; value: string }[] }) {
  const { s, t } = useLocale();
  if (!batch.questions.length) return null;
  const noted = recorded.length > 3 ? [{ item: t("notedCount", { n: recorded.length }), value: "" }] : recorded;
  return <ul className="round-checklist" aria-label={t("roundChecklist")}>
    {noted.map(row => <li key={`done:${row.item}`} className="done"><span className="round-dot" aria-hidden="true"><Check size={11} strokeWidth={3}/></span><span>{row.item}{row.value && ` · ${row.value}`}</span></li>)}
    {batch.questions.map(item => <li key={item.id}><span className="round-dot" aria-hidden="true"/><span>{item.short || item.text}</span><span className="round-hint">{answerHint(item)}</span></li>)}
  </ul>;
}

/**
 * Still missing after a partial answer (B): right above the input, where people look
 * while speaking. Tapping one adds its label to the message box.
 */
function MissingChips({ batch, text, onText }: { batch: IntakeBatch; text: string; onText: (value: string) => void }) {
  const { t, s } = useLocale();
  // Only what was passed over; an unclear answer is asked again in the reply itself.
  const missing = batch.questions.filter(item => item.missed);
  if (!missing.length) return null;
  return <div className="missing-chips" role="group" aria-label={t("stillMissing")}>
    <span className="missing-chips-label">{s("stillMissing")}</span>
    {missing.map(item => { const label = item.short || item.text; return <button type="button" key={item.id} title={t("addToAnswer")}
      onClick={() => onText(text.trim() ? `${text.trim()}，${label}：` : `${label}：`)}>{label}</button>; })}
  </div>;
}

/** Options for this round, folded behind a link unless the user needs them now. */
function OptionsPanel({ batch, disabled, onNone, text, onPick }: { batch: IntakeBatch; disabled: boolean; onNone?: () => void; text: string; onPick?: (token: string) => void }) {
  const { s } = useLocale();
  // The round checklist already previews how to answer; the full options open by
  // themselves only when the user asked how to answer or kept passing a question over.
  const needed = batch.questions.some(item => item.asked_about || item.skipped);
  const [open, setOpen] = useState(needed);
  return <div className="intake-group intake-asking">
    <button type="button" className="text-button intake-options-link" aria-expanded={open} onClick={() => setOpen(v => !v)}>{s(open ? "hideOptions" : "howToAnswer")}<ChevronDown size={15} aria-hidden="true"/></button>
    {open && <ul className="intake-list intake-options">
      {batch.questions.map(item => <IntakeItem key={item.id} item={item} text={text} onPick={disabled ? undefined : onPick} expanded/>)}
    </ul>}
    {open && batch.optional.length > 0 && <p className="guided-question-help">{s("alsoMention")}{batch.optional.map(q => q.short || q.text).join("、")}</p>}
    {onNone && <div className="chat-options"><button disabled={disabled} onClick={onNone}>{s("noneOfThese")}</button></div>}
  </div>;
}

/** One asked point; how to answer it is folded away unless it needs another try. */
function IntakeItem({ item, text, onPick, expanded = false }: { item: IntakeQuestion; text: string; onPick?: (token: string) => void; expanded?: boolean }) {
  const { t, s } = useLocale();
  const hint = intakeHint(item);
  // Options become chips that write into the message box, so a tap and typed words
  // go out together in one message. Numbers keep the plain hint.
  const keys = item.kind === "number" ? [] : Object.keys(item.options);
  // Open when the question needs another try or the user just asked how to answer it.
  const [open, setOpen] = useState(expanded || Boolean(item.retry || item.asked_about || item.skipped));
  const hintId = `intake-hint-${item.id}`;
  return <li>
    <span className="intake-item" title={item.text}>{item.short || item.text}{item.retry && <em className="intake-retry">{s("retryTag")}</em>}
      {hint && !expanded && <button type="button" className="intake-hint-toggle" aria-expanded={open} aria-controls={hintId} aria-label={t(open ? "hideHint" : "showHint")} title={t(open ? "hideHint" : "showHint")} onClick={() => setOpen(v => !v)}><ChevronDown size={15} aria-hidden="true"/></button>}
    </span>
    {hint && open && (onPick && keys.length
      ? <div id={hintId} className="intake-option-chips" role="group" aria-label={`${item.short || item.text} · 可选回答`}>{keys.map(key => {
        const token = optionToken(item, key);
        return <button type="button" key={key} aria-pressed={text.split(/[，,。；;]\s*/).includes(token)} onClick={() => onPick(token)}>{key === "none" ? "没有" : item.options[key]}</button>;
      })}</div>
      : <small id={hintId}>{hint}</small>)}
  </li>;
}

/** After the first pack: optional topics the user may pick; nothing is asked unprompted. */
function RefinePanel({ refine, hasPack, disabled, onTopic }: { refine: Refine; hasPack: boolean; disabled: boolean; onTopic: (topic: string | null) => void }) {
  const { s } = useLocale();
  const active = refine.topics.find(topic => topic.id === refine.active);
  if (active && (active.kind === "advisor" || active.remaining > 0)) return <div className="refine-panel">
    {active.kind === "advisor" && <p>{active.prompt}</p>}
    <button className="text-button" disabled={disabled} onClick={() => onTopic(null)}>{s("changeTopic")}</button>
  </div>;
  const topics = refine.topics.filter(topic => topic.kind === "advisor" ? hasPack : topic.remaining > 0);
  if (!topics.length) return null;
  return <div className="refine-panel">
    <p>{active ? s("topicDone") : refine.prompt}</p>
    <div className="refine-topics">{topics.map(topic => <button key={topic.id} disabled={disabled} onClick={() => onTopic(topic.id)}>
      <strong>{topic.label}</strong><small>{topic.hint}</small>
    </button>)}</div>
  </div>;
}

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

export function GuidedAssessment({ question: q, survey, session, health, conversation, live, outgoing, text, disabled, thinking, error, recovery, onText, onSend, onStop, onRetry, onAccept, onKeep, onAnswer, onFinish, onOpenPack, onAnswerMany, onResolve, onTopic, onStyle, onUndo, onNewAssessment, onConnector, replyCard, onAsk }: Props) {
  const { t, s } = useLocale();
  const intake = survey.intake ?? undefined;
  const batch = intake?.batch ?? undefined;
  // Grouped intake asks several questions at once; a question that stayed unclear
  // too often comes back on its own (kind "single") and uses the usual options.
  const group = isFreeTextBatch(batch) ? batch : undefined;
  const conflicts = session.advisor_reply?.wellness_conflicts as WellnessConflict[] | undefined;
  const changes = (session.advisor_reply?.wellness_changes ?? []) as WellnessConflict[];
  const newPerson = Boolean((session.advisor_reply?.intake_outcome as { new_person?: boolean } | null | undefined)?.new_person);
  const hasPack = Boolean(session.current_run_id);
  const packReady = Boolean(intake?.primary_complete);
  const refine = intake?.refine ?? undefined;
  // Optional topics appear only once the first pack exists: build it first.
  const packBuilt = hasPack || Boolean(intake?.pack_built);
  const showRefine = Boolean(refine && onTopic && packBuilt);
  // With the key questions in and no topic questions asked, the composer talks to the
  // Advisor: plan questions, budget and current supplements.
  const freeChat = Boolean(intake && packReady && (!batch || batch.kind === "free"));
  // The round's questions are asked here when no intake reply asked them: after answering
  // in the questionnaire (no reply yet), or after the Advisor answered a side question
  // (that reply carries no intake outcome), so the conversation picks up where it was.
  const sideAnswer = Boolean(session.advisor_reply && !session.advisor_reply.intake_outcome);
  const askAgain = group?.kind !== "group" ? undefined
    : !session.advisor_reply ? intakeBatchText(group)
    : sideAnswer ? `${t("backToQuestions")}${group.questions.map(item => item.text).join("")}` : undefined;
  const noneAll = group?.kind === "group" && group.questions.every(item => item.kind === "multi" && "none" in item.options);
  const scroll = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const turns = conversation?.sessionId === session.assessment.session_id ? conversation.turns : [];
  const opening = conversation?.origin === "new" && !turns.length && !outgoing;
  // Before the first message: only a greeting typed out in the middle of the page (no
  // progress track or side panel yet), like the start of a chat.
  const openingView = group?.kind === "opening" && !turns.length && !outgoing;
  // A pending choice between a saved and a new answer: shown and blocking in every
  // mode (group, single or free chat), so it can always be resolved.
  const proposalQuestion = survey.questions.find(item => item.id === session.advisor_reply?.wellness_question_id);
  const proposedValue = proposalQuestion ? session.advisor_reply?.proposed_wellness_value ?? null : null;
  const pendingChoice = proposedValue != null || Boolean(conflicts?.length);
  const blocked = session.configuration_changed ? "配置已变化，请开始新的评估。" : session.input_review?.status === "processing" ? "正在整理回答，请稍候。" : pendingChoice ? "请先选择使用新回答或保留原回答。" : !q && !freeChat ? "评估已完成，查看报告后可以继续聊方案。" : undefined;
  const editing = q && q.id in survey.answers;
  const lastTurn = turns.at(-1);
  // Older cached turns lack resumePrompt, but retain the corrected question ID.
  const resumePrompt = lastTurn?.resumePrompt || (lastTurn?.questionId && lastTurn.questionId !== q?.id)
    || (lastTurn?.sourceReplyId === session.advisor_reply?.id && session.advisor_reply?.kind === "profile" && session.advisor_reply.wellness_question_id !== q?.id);
  const promptInHistory = !group && q && !(q.id in survey.answers) && lastTurn?.prompt === q.text && !resumePrompt;

  useEffect(() => {
    following.current = true;
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [q?.id, group && intakeBatchText(group), turns.length, outgoing?.text]);
  useEffect(() => {
    if (!content.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (following.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
    });
    observer.observe(content.current);
    return () => observer.disconnect();
  }, []);

  return <div className={`advisor-layout chat-layout assessment-only guided-assessment ${openingView ? "opening-view" : ""}`}><section className="advisor-conversation" aria-label="Advisor 对话">
    {!openingView && <StageTrack survey={survey} currentStage={intake ? batch?.group : q?.stage} grouped/>}
    <div className={`conversation-scroll ${opening || openingView ? "opening-conversation" : ""}`} ref={scroll} onScroll={() => { const el = scroll.current; if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100; }}><div className="conversation-content" ref={content}>
      {!openingView && <AdvisorHistory conversation={conversation} sessionId={session.assessment.session_id} live={live} opening={opening} outgoing={outgoing} deduplicatePrompts intro={false}/>}
      {!outgoing && <section className="chat-assistant-message" aria-label="当前对话">
        <span className="message-avatar" aria-hidden="true">{!promptInHistory && <Leaf size={21}/>}</span>
        <div className="message-body">
          {/* While the user still has to choose (differing answers, another person), the
              pack prompt stays hidden so only one next step is offered. */}
          {packReady && !pendingChoice && !newPerson && <div className="intake-ready">
            <p>{s(hasPack ? "intakeMore" : packBuilt ? "intakeRebuild" : "intakeReady")}</p>
            <button className="button primary small" disabled={disabled} onClick={hasPack ? onOpenPack ?? onFinish : onFinish}>{s(hasPack ? "openPack" : packBuilt ? "rebuildPack" : "generatePack")}<ArrowRight size={17}/></button>
          </div>}
          {openingView && <div className="speakable"><TypedText key="opening" text={t("openingGreeting")} className="opening-greeting"/><ReadAloud id="opening" text={t("openingGreeting")} sessionId={session.assessment.session_id}/></div>}
          {group ? <>
            {/* Answered in the questionnaire (no Advisor reply asked this round yet), e.g.
                after switching to the chat: ask the round's questions directly. */}
            {group.kind === "group" && askAgain && <div className="speakable"><TypedText key={askAgain} text={askAgain} className="intake-ask"/><ReadAloud id={`ask:${askAgain}`} text={askAgain} sessionId={session.assessment.session_id}/></div>}
            {group.kind !== "opening" && <RoundChecklist batch={group} recorded={((session.advisor_reply?.intake_outcome as { recorded?: { item: string; value: string }[] } | null | undefined)?.recorded) ?? []}/>}
            <IntakeGroup batch={group} disabled={disabled || Boolean(blocked) || Boolean(recovery)} onNone={noneAll && onAnswerMany ? () => onAnswerMany(group.questions, ["none"]) : undefined} text={text} onPick={token => onText(toggleToken(text, token, group.questions.some(item => item.kind === "single" && token.startsWith(`${item.short || item.text}：`))))}/>
          </> : q && !freeChat ? <>
            {batch?.kind === "single" && <p className="guided-question-help">{batch.prompt}</p>}
            {editing && <p className="guided-question-help">正在修改已答内容 · 当前记录：{wellnessAnswerLabel(q, survey.answers[q.id])}</p>}
            {!promptInHistory && <RevealedQuestion key={q.id} text={q.text} opening={opening}/>}
            {!promptInHistory && q.help && <p className="guided-question-help">{q.help}</p>}
            {!blocked && !recovery && <Choices key={`${q.id}:${survey.revision}`} question={q} initial={survey.answers[q.id]} disabled={disabled} onAnswer={onAnswer}/>}
          </> : packReady && intake ? null : <><p>你的日常已经记录好了。接下来一起看看本次目标、生活习惯和个人营养报告。</p><button className="button primary small" disabled={disabled} onClick={onFinish}>查看我的报告<ArrowRight size={17}/></button></>}
          {changes.length > 0 && !pendingChoice && onUndo && <div className="intake-changes" role="status">
            <span>{s("updated")}{changes.map(c => { const question = survey.questions.find(q => q.id === c.question_id); return question ? `${(question as IntakeQuestion).short || question.text} ${wellnessAnswerLabel(question, c.previous)} → ${c.value == null ? t("toConfirm") : wellnessAnswerLabel(question, c.value)}` : c.question_id; }).join("；")}</span>
            <button type="button" className="text-button" disabled={disabled} onClick={onUndo}>{s("undo")}</button>
          </div>}
          {/* Looks like someone else: one question with three answers, no item-by-item card. */}
          {newPerson && conflicts?.length && onResolve ? <div className="guided-conflict new-person" role="status">
            <div className="chat-options">
              {onNewAssessment && <button type="button" disabled={disabled} onClick={onNewAssessment}>{s("newAssessment")}</button>}
              <button type="button" disabled={disabled} onClick={() => onResolve(conflicts.map(c => c.question_id))}>{s("useAllNew")}</button>
              <button type="button" disabled={disabled} onClick={() => onResolve([])}>{s("keepAllOld")}</button>
            </div>
          </div>
          : conflicts?.length && onResolve ? <ConflictCard key={session.advisor_reply!.id} conflicts={conflicts} questions={survey.questions} disabled={disabled} onResolve={onResolve}/>
          : proposedValue != null && proposalQuestion && <div className="guided-conflict" role="status"><p>「{proposalQuestion.text}」之前记录的是「{proposalQuestion.id in survey.answers ? wellnessAnswerLabel(proposalQuestion, survey.answers[proposalQuestion.id]) : "尚未记录"}」，这次理解为「{wellnessAnswerLabel(proposalQuestion, proposedValue as WellnessValue)}」。现在以哪一个为准？</p><div className="chat-options"><button disabled={disabled} onClick={() => onAccept(proposedValue as WellnessValue)}>使用新回答</button><button disabled={disabled} onClick={onKeep}>保留原回答</button></div></div>}
          {!pendingChoice && replyCard}
          {hasPack && freeChat && !pendingChoice && onAsk && session.advisor_reply?.kind !== "cart" && session.advisor_reply?.kind !== "budget" && <div className="next-steps" role="group" aria-label={t("nextTitle")}>
            <span>{s("nextTitle")}</span>
            <div className="chat-options">{(["Score", "Why", "Budget", "Daily"] as const).map(key => <button key={key} type="button" disabled={disabled || Boolean(blocked)} onClick={() => onAsk(t(`next${key}Prompt`))}>{s(`next${key}`)}</button>)}</div>
          </div>}
          {showRefine && refine && onTopic && !pendingChoice && <RefinePanel refine={refine} hasPack={hasPack} disabled={disabled || Boolean(recovery)} onTopic={onTopic}/>}
          {recovery}
        </div>
      </section>}
      {thinking && <p className="guided-thinking" role="status"><span/>正在理解你的回答…</p>}
      {error && <p className="notice subtle" role="alert">{error}</p>}
      {onStop && <button className="text-button guided-stream-action" onClick={onStop}>停止生成</button>}
      {onRetry && <button className="text-button guided-stream-action" disabled={disabled} onClick={onRetry}>重新生成回答</button>}
    </div></div>
    {!openingView && intake?.styles && intake.styles.length > 1 && onStyle && <div className="reply-style" role="group" aria-label={t("replyStyle")}>
      {onConnector && packBuilt && <span className="composer-extras">
        <button type="button" className="text-button" disabled={disabled} onClick={() => onConnector("labels")}><Camera size={14} aria-hidden="true"/>拍照识别标签</button>
        <button type="button" className="text-button" disabled={disabled} onClick={() => onConnector("wearable")}><Watch size={14} aria-hidden="true"/>连接穿戴设备</button>
      </span>}
      <span>{s("replyStyle")}</span>
      {intake.styles.map(style => <button key={style.id} type="button" aria-pressed={intake.style === style.id} disabled={disabled} onClick={() => { if (intake.style !== style.id) onStyle(style.id); }}>{style.label}</button>)}
    </div>}
    {group && group.kind !== "opening" && turns.length > 0 && !blocked && <MissingChips batch={group} text={text} onText={onText}/>}
    <AdvisorComposer voiceSessionId={session.assessment.session_id} health={health} text={text} onChange={onText} onSubmit={onSend} disabled={disabled} blockedReason={blocked} placeholder={freeChat ? t("freePlaceholder") : group?.kind === "opening" ? t("openingPlaceholder") : group ? t("intakePlaceholder") : q?.kind === "number" ? `输入数字${q.unit ? `（${q.unit}）` : ""}或直接描述…` : "回答问题，或说说想修改的信息…"}/>
  </section>{!openingView && <PackProgress survey={survey} currentStage={intake ? batch?.group : q?.stage} grouped hasPack={hasPack} onOpen={disabled ? undefined : intake && !hasPack ? (pendingChoice || newPerson ? undefined : onFinish) : onOpenPack ?? onFinish}/>}</div>;
}
