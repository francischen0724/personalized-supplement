"use client";
import { ArrowRight, Check } from "lucide-react";
import { useLocale } from "@/lib/i18n";
import type { Wellness } from "@/lib/wellness";
import { PackGlyph } from "./art";
import { stageStates } from "./stage-track";

/**
 * The right-hand panel in both assessment modes: what each stage has told us
 * so far. Products are only known once the backend generates a plan, so
 * nothing here predicts them; when every stage is in, it opens the pack.
 */
export function PackProgress({ survey, currentStage, grouped = false, hasPack = false, onOpen }: { survey: Wellness; currentStage?: string; grouped?: boolean; hasPack?: boolean; onOpen?: () => void }) {
  const { t, s } = useLocale();
  const intake = grouped ? survey.intake ?? undefined : undefined;
  const stages = stageStates(survey, currentStage, Boolean(intake));
  // Grouped intake can build the first pack as soon as the key questions are in.
  const ready = intake ? intake.primary_complete : survey.complete;
  return <aside className="pack-progress" aria-label={t("packTitle")}>
    <div className="pack-progress-head">
      <PackGlyph size={52} fill="#FFFFFF"/>
      <div><h2>{s("packTitle")}</h2><p>{ready ? s("packReady") : s("packCollecting")}</p></div>
    </div>
    <ol className="pack-progress-list">
      {stages.map(stage => <li key={stage.id} data-state={stage.done ? "done" : stage.current ? "current" : "waiting"}>
        <span className="pack-progress-mark" aria-hidden="true">{stage.done && <Check size={14} strokeWidth={3}/>}</span>
        <span className="pack-progress-text"><strong>{stage.label}</strong>
          <span>{stage.current && !stage.done ? s("stageCurrent") : stage.done ? stage.summary || s("stageAnswered", { a: stage.answered, b: stage.total }) : stage.answered ? s("stageAnswered", { a: stage.answered, b: stage.total }) : ""}</span>
        </span>
      </li>)}
    </ol>
    {ready && onOpen
      ? <button className="button primary full pack-progress-open" onClick={onOpen}>{s(intake && !hasPack ? "generatePack" : "openPack")}<ArrowRight size={16}/></button>
      : <p className="pack-progress-note">{s("packProgressNote")}</p>}
  </aside>;
}
