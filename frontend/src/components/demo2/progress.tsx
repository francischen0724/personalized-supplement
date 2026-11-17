import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { fieldLabel, fieldValue, type IntakeView, type Locale } from "@/lib/demo2";

// Presentation groups only. Required fields and the next question come from the server.
const groups = [
  { id: "safety", domains: ["F01", "F02", "F04", "F05", "F06", "F07"], zh: "基本情况", en: "Your context" },
  { id: "goals", domains: ["F03", "F08"], zh: "目标与饮食", en: "Goals & diet" },
  { id: "routine", domains: ["F09", "F10", "F11", "F12", "F13"], zh: "日常习惯", en: "Daily routine" },
  { id: "preferences", domains: ["F14", "F15"], zh: "方案偏好", en: "Preferences" },
];

export function IntakeProgress({ view, locale, sidebar = false }: { view: IntakeView | null; locale: Locale; sidebar?: boolean }) {
  const stages = groups.map(group => {
    const fields = view?.config.fields.filter(f => group.domains.includes(f.domain)) || [];
    const known = fields.filter(f => view?.profile.fields?.[f.id]?.status === "known");
    const missing = fields.filter(f => view?.missing_fields.includes(f.id));
    const skipped = missing.filter(f => view?.skipped[f.id]);
    const pending = missing.filter(f => !view?.skipped[f.id]);
    const current = fields.some(f => view?.question?.field_ids.includes(f.id));
    const done = Boolean(view && known.length && !missing.length);
    return { ...group, known, missing, skipped, pending, current, done, state: done ? "done" : current ? "current" : "waiting" };
  });
  const saved = Object.values(view?.profile.fields || {}).filter(v => v.status === "known").length;
  if (sidebar) return <ol className="pack-progress-list">{stages.map(stage => <li key={stage.id} data-state={stage.state}>
    <span className="pack-progress-mark" aria-hidden="true">{stage.done && <Check size={14} strokeWidth={3}/>}</span>
    <span className="pack-progress-text"><strong>{stage[locale]}</strong><span>
      {stage.known.slice(0, 2).map(f => `${fieldLabel(f, locale)}: ${fieldValue(f, view?.profile.fields?.[f.id]?.value, locale)}`).join(" · ")
        || (stage.current ? (locale === "zh" ? "正在了解" : "In progress") : (locale === "zh" ? "按需补充" : "As needed"))}
    </span>{stage.pending.length > 0 && <span>{locale === "zh" ? `待补充 ${stage.pending.length} 项` : `${stage.pending.length} to clarify`}</span>}
      {stage.skipped.length > 0 && <span>{locale === "zh" ? `已跳过 ${stage.skipped.length} 项 · 保持未知` : `${stage.skipped.length} skipped · Still unknown`}</span>}</span>
  </li>)}</ol>;
  return <div className="stage-track" style={{ "--stage-count": 4 } as CSSProperties}>
    <ol className="stage-track-steps" aria-label={locale === "zh" ? "信息整理进度" : "Information progress"}>
      {stages.map((stage, i) => <li key={stage.id} data-state={stage.state} aria-current={stage.current ? "step" : undefined}><b>{i + 1}</b><span>{stage[locale]}</span></li>)}
    </ol>
    <div className="stage-track-bar" aria-hidden="true">{stages.map(stage => <span key={stage.id} data-state={stage.state}><i style={{ width: `${stage.known.length + stage.missing.length ? stage.known.length / (stage.known.length + stage.missing.length) * 100 : 0}%` }}/></span>)}</div>
    <div className="stage-track-meta"><span className="helper">{locale === "zh" ? "按需补问 · 跳过不计完成" : "Relevant follow-ups · Skipped is unresolved"}</span>
      <span className="stage-track-figure">{locale === "zh" ? `已记录 ${saved} 项` : `${saved} saved`}</span></div>
  </div>;
}
