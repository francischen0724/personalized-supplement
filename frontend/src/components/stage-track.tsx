"use client";
import type { CSSProperties, ReactNode } from "react";
import { useLocale } from "@/lib/i18n";
import { wellnessAnswerLabel, type Wellness } from "@/lib/wellness";

export type StageState = { id: string; label: string; done: boolean; current: boolean; answered: number; total: number; summary: string };

/** Per-stage progress shared by the stage track and the pack panel. */
export function stageStates(survey: Wellness, currentStage?: string): StageState[] {
  return Object.entries(survey.stages).map(([id, label]) => {
    const questions = survey.questions.filter(q => q.stage === id);
    const answered = questions.filter(q => q.id in survey.answers);
    const done = questions.length > 0 && answered.length === questions.length;
    const summary = [...new Set(answered.map(q => wellnessAnswerLabel(q, survey.answers[q.id])))].slice(0, 2).join("，");
    return { id, label, done, current: id === currentStage, answered: answered.length, total: questions.length, summary };
  });
}

/**
 * The one progress display used by both the questionnaire and the Advisor
 * chat: four stage labels over four segments that fill as questions are
 * answered. Only the questionnaire announces it as a progressbar; the chat
 * shows the same picture without a second progress role.
 */
export function StageTrack({ survey, currentStage, announce = false, children }: { survey: Wellness; currentStage?: string; announce?: boolean; children?: ReactNode }) {
  const { t, s } = useLocale();
  const stages = stageStates(survey, currentStage);
  const total = survey.questions.length;
  const done = survey.questions.filter(q => q.id in survey.answers).length;
  const progress = total ? Math.round(done / total * 100) : 0;
  const bar = announce
    ? { role: "progressbar", "aria-label": t("progressLabel"), "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": progress }
    : { "aria-hidden": true };
  const columns = { "--stage-count": stages.length } as CSSProperties;
  return <div className="stage-track" style={columns}>
    <ol className="stage-track-steps" aria-label={t("stagesLabel")}>
      {stages.map((stage, index) => <li key={stage.id} data-state={stage.done ? "done" : stage.current ? "current" : "waiting"} aria-current={stage.current ? "step" : undefined}>
        <b>{index + 1}</b><span>{stage.label}</span>
      </li>)}
    </ol>
    <div className="stage-track-bar" {...bar}>
      {stages.map(stage => <span key={stage.id} data-state={stage.done ? "done" : stage.current ? "current" : "waiting"}><i style={{ width: `${stage.total ? Math.round(stage.answered / stage.total * 100) : 0}%` }}/></span>)}
    </div>
    <div className="stage-track-meta">
      {children}
      <span className="stage-track-figure"><strong>{progress}%</strong><span>{s("doneCount", { a: done, b: total })}</span></span>
    </div>
  </div>;
}
