import type { SessionView } from "./types";

export type WellnessValue = string | number | string[];
export type WellnessQuestion = {
  id: string; stage: string; text: string; kind: "single" | "multi" | "number";
  options: Record<string, string>; help?: string; goal?: string;
  minimum?: number; maximum?: number; step?: number; unit?: string;
  minimum_items?: number; maximum_items?: number;
};
export type ReportItem = { title: string; text: string; source: string };
export type Wellness = {
  schema_version: string; revision: number; stages: Record<string, string>;
  questions: WellnessQuestion[]; answers: Record<string, WellnessValue>;
  next_question_id: string | null; complete: boolean;
  report: {
    version: string; profile_version: number; survey_revision: number; schema_version: string;
    run_id: string | null; demo_only: boolean; score: number | null; score_note: string;
    bmi: number | null; goals: string[]; primary_goal: string | null;
    dimensions: { id: string; label: string; score: number | null; basis: string }[];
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
