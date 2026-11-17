"use client";
import { useRef, useState } from "react";
import { fieldLabel, fieldUnit, parseFieldInput, type IntakeView, type Locale } from "@/lib/demo2";
import { IntakeProgress } from "./progress";

export function ModuleForm({ view, locale, disabled, onSave, onReport }: {
  view: IntakeView; locale: Locale; disabled: boolean;
  onSave: (updates: Record<string, unknown>, skipped: Record<string, string>) => Promise<unknown>;
  onReport: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const saving = useRef(false);
  const t = (zh: string, en: string) => locale === "zh" ? zh : en;
  const field = view.config.fields.find(f => f.id === view.question?.field_ids[0]);
  const draft = field ? drafts[field.id] || "" : "";
  const options = field ? (locale === "zh" ? field.options : field.options_en) || {} : {};
  const question = field && view.config.questions.find(q => q.enabled && q.targets.length === 1 && q.targets[0] === field.id && ["required", "conditional", "optional"].includes(q.mode));
  const questionText = question?.text.zh === "可以上传这些产品的正面和完整成分标签，或手动填写产品名称与版本吗？"
    ? t("请填写正在使用的补剂名称与规格，也可以直接输入标签上的文字。", "Please type the names and specifications of your current supplements. You can also type the text from their labels.")
    : question?.text[locale];
  const set = (value: string) => field && setDrafts(old => ({ ...old, [field.id]: value }));
  async function save(value: string, skip?: string) {
    if (!field || disabled || saving.current) return;
    saving.current = true; setError("");
    try {
      await onSave(skip ? {} : { [field.id]: parseFieldInput(field, value) }, skip ? { [field.id]: skip } : {});
      setDrafts(old => ({ ...old, [field.id]: "" }));
    } catch { setError(t("还没有保存成功，请重试。填写内容已保留。", "Not saved yet. Please retry; your entry is retained.")); }
    finally { saving.current = false; }
  }
  return <section className="intake-module-form intake-step-form" aria-label={t("标准评估", "Standard assessment")}>
    <IntakeProgress view={view} locale={locale}/>
    <div className="standard-questionnaire"><div className="quiz-inner">
      <p className="quiz-kicker">{t("认识你的日常", "Getting to know your routine")}</p>
      <h1>{field ? questionText || fieldLabel(field, locale) : t("已经了解了初步情况", "Your initial assessment is ready")}</h1>
      {field ? <form onSubmit={event => { event.preventDefault(); void save(draft); }}>
        {field.value_type === "enum" || field.value_type === "enum_list" ? <div className="quiz-options" role="group" aria-label={fieldLabel(field, locale)}>
          {Object.entries(options).map(([value, label]) => <button type="button" className={`quiz-option ${draft.split("\n").includes(value) ? "selected" : ""}`} key={value} disabled={disabled} aria-pressed={field.value_type === "enum_list" ? draft.split("\n").includes(value) : undefined} onClick={() => {
            if (field.value_type === "enum") void save(value);
            else set((draft.split("\n").includes(value) ? draft.split("\n").filter(v => v !== value) : [...draft.split("\n"), value]).filter(Boolean).join("\n"));
          }}>{label}</button>)}
        </div> : <div className="quiz-number"><input aria-label={fieldLabel(field, locale)} type={field.value_type === "integer" || field.value_type === "number" ? "number" : "text"} min={field.minimum ?? undefined} max={field.maximum ?? undefined} step={field.value_type === "integer" ? 1 : "any"} disabled={disabled} value={draft} onChange={e => set(e.target.value)}/><span>{fieldUnit(field, locale)}</span></div>}
        {field.value_type !== "enum" && <button className="button primary quiz-next" disabled={disabled || !draft.trim()}>{t("下一题", "Next")}</button>}
        <div className="quiz-actions"><button type="button" className="text-button" disabled={disabled} onClick={() => void save("", "unknown")}>{t("不清楚", "Not sure")}</button><button type="button" className="text-button" disabled={disabled} onClick={() => void save("", "declined")}>{t("暂不提供", "Prefer not to say")}</button></div>
      </form> : <p>{t("可以先看报告，再慢慢补充细节。", "View your report and add details whenever you like.")}</p>}
      {error && <p role="alert">{error}</p>}
      <p className="quiz-footnote">{t("随时可以切换到聊天，已回答的内容会保留。", "Switch to chat anytime. Your answers are retained.")}</p>
      <button type="button" className="button secondary" disabled={disabled} onClick={onReport}>{t("查看初版报告", "View initial report")}</button>
    </div></div>
  </section>;
}
