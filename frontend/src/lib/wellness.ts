import type { SessionView } from "./types";

export type WellnessValue = string | number | string[];
export type WellnessQuestion = {
  id: string; stage: string; text: string; kind: "single" | "multi" | "number";
  options: Record<string, string>; help?: string; goal?: string;
  minimum?: number; maximum?: number; step?: number; unit?: string;
  minimum_items?: number; maximum_items?: number;
};
export type ReportItem = { title: string; text: string; source: string };
/** A question as asked in grouped intake. */
export type IntakeQuestion = WellnessQuestion & { short?: string; group?: string; primary?: boolean; retry?: boolean; asked_about?: boolean; skipped?: boolean; explain?: string;
  /** Asked last round but not mentioned in the answer. */
  missed?: boolean };

/** A short "how to answer" hint for a question in the round checklist. */
export function answerHint(question: IntakeQuestion): string {
  if (question.kind === "number") return `说个数字${question.unit ? `（${question.unit}）` : ""}`;
  // "都不是 / 不适用" are fallbacks, not examples of an answer.
  const labels = Object.entries(question.options).filter(([key]) => key !== "none" && key !== "not_applicable").map(([, label]) => label);
  return labels.length > 3 ? `${labels.slice(0, 3).join(" / ")} …` : labels.join(" / ");
}
/** An optional topic offered after the first pack; "advisor" topics talk to the Advisor. */
export type RefineTopic = { id: string; kind: "advisor" | "goals" | "questions"; label: string; hint: string; prompt: string; total: number; remaining: number };
/**
 * The standard questionnaire's plan: the same groups and checkpoint as grouped intake,
 * asked one question at a time. `order` is the whole questionnaire for "answer everything".
 */
export type FormPlan = {
  phase: "primary" | "topic" | "checkpoint"; next_question_id: string | null; topic: string | null;
  order: string[]; primary_ids: string[]; group_of: Record<string, string>; remaining: string[];
};
export type Refine = { prompt: string; active: string | null; topics: RefineTopic[] };
/** What to ask together next; chosen by the backend, never by the language model. */
export type IntakeBatch = {
  /** "opening": one open self-introduction before anything is known. */
  /** "free": after the key questions, nothing asked, but anything said is captured. */
  kind: "opening" | "group" | "single" | "free"; phase: "primary" | "more"; group: string; label: string; prompt: string;
  anchor_id: string; questions: IntakeQuestion[]; optional: IntakeQuestion[];
  topics?: string[]; example?: string;
};
/** A grouped-intake answer that differs from the saved one; the user picks per item. */
export type WellnessConflict = { question_id: string; value: WellnessValue; previous: WellnessValue };
export type Intake = {
  groups: { id: string; label: string; total: number; answered: number; question_ids: string[] }[];
  primary_total: number; primary_answered: number; primary_complete: boolean; remaining: number;
  batch: IntakeBatch | null;
  /** Present once the primary questions are answered. */
  refine?: Refine | null;
  /** A pack was built at least once in this assessment. */
  pack_built?: boolean;
  /** Reply style in effect ("brief" / "standard") and the choices offered. */
  style?: string | null;
  styles?: { id: string; label: string }[];
};
export type Wellness = {
  schema_version: string; revision: number; stages: Record<string, string>;
  questions: WellnessQuestion[]; answers: Record<string, WellnessValue>;
  next_question_id: string | null; complete: boolean;
  /** Grouped intake; absent for sessions that started on an older question set. */
  intake?: Intake | null;
  form?: FormPlan | null;
  report: {
    version: string; profile_version: number; survey_revision: number; schema_version: string;
    run_id: string | null; demo_only: boolean; score: number | null; score_note: string;
    bmi: number | null; goals: string[]; primary_goal: string | null;
    dimensions: {
      id: string; label: string; score: number | null; basis: string;
      /** estimated: a stand-in answer; basic: key answers only; refined: extra answers too. */
      precision?: "estimated" | "basic" | "refined" | null; refine_topic?: string | null; refine_left?: number;
    }[];
    score_precision?: "basic" | "refined" | null;
    daily_tasks: ReportItem[]; goal_observations: ReportItem[]; concerns: ReportItem[]; reminders: ReportItem[];
    diet_tips: ReportItem[]; routine_tips: ReportItem[]; answered_count: number; question_count: number;
  };
  reference_catalog: { id: string; name: string; category: string; status: string }[];
};
export function wellnessOf(session: SessionView): Wellness | undefined {
  const value = session.wellness as unknown as Wellness | undefined;
  return value?.schema_version ? value : undefined;
}

export function toggleChoice(selected: string[], key: string, maximum = 30): string[] {
  if (selected.includes(key)) return selected.filter(v => v !== key);
  if (key === "none") return [key];
  const previous = selected.filter(v => v !== "none");
  return previous.length >= maximum ? previous : [...previous, key];
}

export function wellnessAnswerLabel(question: WellnessQuestion, value: WellnessValue): string {
  return Array.isArray(value) ? value.map(v => question.options[v] || v).join("、")
    : question.options[String(value)] || `${value}${question.unit ? ` ${question.unit}` : ""}`;
}

/** One line for the chat history: the group prompt and what it asked about. */
export function intakeBatchText(batch: IntakeBatch): string {
  if (batch.kind === "opening") return `${batch.prompt}${(batch.topics ?? []).join("、")}`;
  return `${batch.prompt}${batch.questions.map(q => q.short || q.text).join("、")}`;
}

/** The words an option chip adds to the message box, e.g. "饮食类型：荤素均衡". */
export function optionToken(question: IntakeQuestion, key: string): string {
  const label = key === "none" ? "没有" : question.options[key] || key;
  return `${question.short || question.text}：${label}`;
}

/** Add a chip's words to the message, or take them out again if already there. */
export function toggleToken(text: string, token: string, single = false): string {
  // Punctuation the user typed between pieces is tidied, so chips join cleanly.
  const parts = text.split(/[，,。；;]\s*/).map(part => part.trim()).filter(Boolean);
  if (parts.includes(token)) return parts.filter(part => part !== token).join("，");
  // A single-choice question keeps one answer: another option replaces the first.
  const prefix = token.slice(0, token.indexOf("：") + 1);
  const kept = single && prefix ? parts.filter(part => !part.startsWith(prefix)) : parts;
  return [...kept, token].join("，");
}

/** Opening and group turns are answered in free text against several questions at once. */
export function isFreeTextBatch(batch: IntakeBatch | null | undefined): batch is IntakeBatch {
  return batch?.kind === "group" || batch?.kind === "opening" || batch?.kind === "free";
}

/** Short option hint shown under an intake question, when the options are few enough to read. */
export function intakeHint(question: IntakeQuestion): string | undefined {
  if (question.kind === "number") return question.unit ? `直接说数字，单位：${question.unit}` : undefined;
  const multiNone = question.kind === "multi" && "none" in question.options;
  const labels = Object.entries(question.options).filter(([key]) => !(multiNone && key === "none")).map(([, label]) => label);
  if (labels.length && labels.length <= 13) return labels.join("、") + (multiNone ? "，没有的话说「没有」" : "");
  if (labels.length) return `如${labels.slice(0, 4).join("、")}等` + (multiNone ? "；没有的话说「没有」" : "");
  return undefined;
}
