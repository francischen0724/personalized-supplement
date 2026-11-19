"use client";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCheck, Leaf, Moon, Heart, Brain, Eye, Dumbbell, Shield, Sparkles, Smile, Bone, Activity, Utensils, Scissors } from "lucide-react";
import { toggleChoice, wellnessOf, type Wellness, type WellnessQuestion, type WellnessValue } from "@/lib/wellness";
import type { SessionView } from "@/lib/types";
import { useLocale } from "@/lib/i18n";
import { PackProgress } from "./pack-progress";
import { StageTrack } from "./stage-track";

const goalIcons = { skin: Sparkles, body: Activity, energy: Leaf, sleep: Moon, immune: Shield, gut: Utensils, brain: Brain, mood: Smile, hair: Scissors, eye: Eye, sport: Dumbbell, bone: Bone, heart: Heart };

function QuestionInput({ q, initial, disabled, onSubmit }: { q: WellnessQuestion; initial?: WellnessValue; disabled: boolean; onSubmit: (value: WellnessValue) => void }) {
  const [selected, setSelected] = useState<string[]>(Array.isArray(initial) ? initial : []);
  const [number, setNumber] = useState(typeof initial === "number" ? String(initial) : "");
  const numeric = Number(number);
  const validNumber = number.trim() !== "" && Number.isFinite(numeric) && numeric >= (q.minimum ?? 0) && numeric <= (q.maximum ?? Infinity) && Math.abs(numeric / (q.step || 1) - Math.round(numeric / (q.step || 1))) < 0.000001;
  return <>
    {q.kind === "number" ? <form className="quiz-number" onSubmit={e => { e.preventDefault(); if (validNumber && !disabled) onSubmit(numeric); }}>
      <div><input autoFocus aria-label={q.text} type="number" inputMode="decimal" min={q.minimum} max={q.maximum} step={q.step} value={number} placeholder="请输入" disabled={disabled} onChange={e => setNumber(e.target.value)}/><span>{q.unit}</span></div>
      <p className="muted">可填写 {q.minimum}–{q.maximum} {q.unit}</p>
      <button className="quiz-next" disabled={disabled || !validNumber}>下一题<ArrowRight size={18}/></button>
    </form> : <>
      <div className={`quiz-options ${q.id === "goals" || q.id === "priority" ? "goal-options" : ""}`} role="group" aria-label={q.text}>
        {Object.entries(q.options).map(([key, label]) => {
          const Icon = goalIcons[key as keyof typeof goalIcons];
          const checked = q.kind === "multi" ? selected.includes(key) : initial === key;
          return <button key={key} type="button" className={`quiz-option ${checked ? "selected" : ""}`} aria-pressed={checked} disabled={disabled} onClick={() => q.kind === "single" ? onSubmit(key) : setSelected(toggleChoice(selected, key, q.maximum_items))}>
            {Icon && (q.id === "goals" || q.id === "priority") && <span className="goal-icon"><Icon size={27} strokeWidth={1.5}/></span>}<span>{label}</span><span className="choice-check" aria-hidden="true">{checked && <Check size={15}/>}</span>
          </button>;
        })}
      </div>
      {q.kind === "multi" && <div className="quiz-submit"><span>已选 {selected.length}{q.maximum_items === 4 ? " / 4" : ""} 项</span><button className="quiz-next" disabled={disabled || selected.length < (q.minimum_items ?? 1)} onClick={() => onSubmit(selected)}>继续<ArrowRight size={18}/></button></div>}
    </>}
  </>;
}

export function StandardQuestionnaire({ session, disabled, onAnswer, onFinish, onOpenPack, onTopic, onDecline, answerError, assistant, conversation, advanceKey = 0 }: { onTopic?: (topic: string | null) => void; onDecline?: (q: WellnessQuestion) => void; answerError?: string; session: SessionView; disabled: boolean; onAnswer: (q: WellnessQuestion, value: WellnessValue, survey: Wellness) => Promise<SessionView | undefined>; onFinish: () => void; onOpenPack?: () => void; assistant?: (question: WellnessQuestion | undefined, survey: Wellness) => ReactNode; conversation?: (question: WellnessQuestion | undefined, survey: Wellness, submit: (value: WellnessValue) => Promise<SessionView | undefined>, saving: boolean) => ReactNode; advanceKey?: number }) {
  const { s } = useLocale();
  const survey = wellnessOf(session);
  const [cursor, setCursor] = useState<string>();
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const reply = session.advisor_reply;
  const clarifyingEdit = reply?.kind === "clarification" && !reply.can_stream && reply.wellness_question_id && survey?.answers[reply.wellness_question_id] !== undefined;
  const pendingQuestion = reply?.proposed_wellness_value != null || clarifyingEdit ? reply?.wellness_question_id : undefined;
  // The form asks like grouped intake (key questions, then a pack checkpoint, then
  // topics); the chat keeps its own question context and is not affected.
  const plan = conversation ? undefined : survey?.form ?? undefined;
  const [everything, setEverything] = useState(false);
  const planned = plan ? (everything && plan.phase === "checkpoint" ? plan.remaining[0] : plan.next_question_id) : survey?.next_question_id;
  const q = survey?.questions.find(q => q.id === pendingQuestion) || survey?.questions.find(q => q.id === cursor) || survey?.questions.find(q => q.id === planned);
  useEffect(() => { setCursor(undefined); }, [advanceKey]);
  useEffect(() => { heading.current?.focus(); window.scrollTo({ top: 0, behavior: "instant" }); }, [q?.id]);
  if (!survey) return <div className="surface"><h1>请刷新连接后继续</h1><p>当前服务尚未提供新版标准问卷。</p></div>;
  const order = plan ? plan.order : survey.questions.map(item => item.id);
  const index = q ? order.indexOf(q.id) : order.length;
  // "上一题" goes back to the closest earlier question that has an answer.
  const previous = order.slice(0, Math.max(index, 0)).reverse().find(id => id in survey.answers);
  async function submit(value: WellnessValue) {
    if (!q || !survey || lock.current || disabled) return;
    lock.current = true; setSaving(true);
    try {
      const fresh = await onAnswer(q, value, survey);
      if (fresh) {
        const updated = wellnessOf(fresh)!;
        // After editing, continue with the next applicable question; new branches are never skipped.
        // The form returns to its plan; the older flow steps to the next question.
        const position = updated.questions.findIndex(item => item.id === q.id);
        setCursor(!conversation && cursor && !updated.form ? updated.questions[position + 1]?.id : undefined);
      }
      return fresh;
    } finally { lock.current = false; setSaving(false); }
  }
  // Both presentations consume the same server-selected applicable questions.
  if (conversation) return conversation(q, survey, submit, saving);
  return <div className="assessment-shell"><section className="standard-quiz" aria-label={assistant ? "AI 辅助评估" : "标准问卷"}>
    <StageTrack survey={survey} currentStage={plan ? (q ? plan.group_of[q.id] : undefined) : q?.stage} announce grouped={Boolean(plan)}>
      <button className="text-button" disabled={disabled || saving || !previous} onClick={() => setCursor(previous)}><ArrowLeft size={16}/>上一题</button>
    </StageTrack>
    <div className="quiz-body">
    {q ? <div className="quiz-question"><span className="quiz-kicker">{survey.stages[q.stage]}{q.kind === "multi" ? " · 多选" : ""}</span><h1 ref={heading} tabIndex={-1}>{q.text}</h1>{q.help && <p className="quiz-help">{q.help}</p>}
      <QuestionInput key={`${q.id}:${session.assessment.session_id}`} q={q} initial={survey.answers[q.id]} disabled={disabled || saving || session.configuration_changed} onSubmit={value => void submit(value)}/>
      {answerError && <p className="quiz-error" role="alert">{answerError}</p>}
      {plan && onDecline && !plan.primary_ids.includes(q.id) && <button type="button" className="text-button quiz-decline" disabled={disabled || saving} onClick={() => { setCursor(undefined); onDecline(q); }}>{s("declineQuestion")}</button>}
      {saving && <p className="quiz-saving" role="status">正在保存…</p>}
    </div> : plan && survey.intake?.primary_complete ? <FormCheckpoint survey={survey} plan={plan} hasPack={Boolean(session.current_run_id)} disabled={disabled} heading={heading} onFinish={onFinish} onTopic={topic => { setEverything(false); setCursor(undefined); onTopic?.(topic); }} onEverything={() => { setCursor(undefined); setEverything(true); }}/> : <div className="quiz-complete"><span className="complete-symbol"><CheckCheck size={32}/></span><h1 ref={heading} tabIndex={-1}>你的日常，已经记录好了。</h1><p>接下来，看看本次目标、生活习惯与个人营养报告。</p><button className="quiz-next" disabled={disabled} onClick={onFinish}>查看我的报告<ArrowRight size={18}/></button><button className="text-button" disabled={disabled} onClick={() => setCursor(survey.questions[0].id)}>回顾并修改答案</button></div>}
    {assistant?.(q, survey)}
    <div className="quiz-footnote"><Leaf size={15}/><span>{assistant ? "答案自动保存。两种方式共用同一份进度；点选不调用 AI。" : "答案自动保存，题目数量随所选目标调整。问卷不调用 AI；补剂组合仍由演示规则决定。"}</span></div>
    </div>
  </section><PackProgress survey={survey} currentStage={plan ? (q ? plan.group_of[q.id] : undefined) : q?.stage} grouped={Boolean(plan)} hasPack={Boolean(session.current_run_id)} onOpen={disabled ? undefined : onOpenPack ?? onFinish}/></div>;
}

/**
 * After the key questions: the same checkpoint as grouped intake. See the first pack,
 * fill in a topic, or keep answering the whole questionnaire.
 */
function FormCheckpoint({ survey, plan, hasPack, disabled, heading, onFinish, onTopic, onEverything }: { survey: Wellness; plan: NonNullable<Wellness["form"]>; hasPack: boolean; disabled: boolean; heading: RefObject<HTMLHeadingElement | null>; onFinish: () => void; onTopic: (topic: string) => void; onEverything: () => void }) {
  const { s } = useLocale();
  const topics = (survey.intake?.refine?.topics ?? []).filter(topic => topic.kind !== "advisor" && topic.remaining > 0);
  const built = Boolean(survey.intake?.pack_built);
  return <div className="quiz-complete form-checkpoint">
    <span className="complete-symbol"><CheckCheck size={32}/></span>
    <h1 ref={heading} tabIndex={-1}>{s("formCheckpointTitle")}</h1>
    <p>{s(hasPack ? "formCheckpointHasPack" : "formCheckpointText")}</p>
    <button className="quiz-next" disabled={disabled} onClick={onFinish}>{s(hasPack ? "openPack" : built ? "rebuildPack" : "generatePack")}<ArrowRight size={18}/></button>
    {topics.length > 0 && <div className="form-topics">
      <p className="muted">{s("formTopicsLead")}</p>
      <div className="refine-topics">{topics.map(topic => <button type="button" key={topic.id} className="refine-topic" disabled={disabled} onClick={() => onTopic(topic.id)}>
        <strong>{topic.label}</strong><span>{s("formTopicLeft", { n: topic.remaining })}</span>
      </button>)}</div>
    </div>}
    {plan.remaining.length > 0 && <button className="text-button" disabled={disabled} onClick={onEverything}>{s("formEverything", { n: plan.remaining.length })}<ArrowRight size={15}/></button>}
  </div>;
}
