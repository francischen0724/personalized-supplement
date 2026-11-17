"use client";
import { useState } from "react";
import { fieldLabel, fieldUnit, parseFieldInput, type IntakeView, type Locale } from "@/lib/demo2";
import { IntakeProgress } from "./progress";

export function ModuleForm({ view, locale, disabled, onSave, onReport }: {
  view: IntakeView; locale: Locale; disabled: boolean;
  onSave: (updates: Record<string, unknown>, skipped: Record<string, string>) => Promise<unknown>;
  onReport: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const t = (zh: string, en: string) => locale === "zh" ? zh : en;
  const fields = view.config.fields.filter(f => view.question?.field_ids.includes(f.id));
  const set = (id: string, value: string) => setDrafts(old => ({ ...old, [id]: value }));
  return <section className="intake-module-form" aria-label={t("标准评估", "Standard assessment")}>
    <IntakeProgress view={view} locale={locale}/>
    <form className="surface" onSubmit={async event => {
      event.preventDefault(); setError("");
      const updates: Record<string, unknown> = {}, skipped: Record<string, string> = {};
      try {
        for (const field of fields) {
          const raw = drafts[field.id] || "";
          if (!raw.trim()) continue;
          if (raw === "__unknown" || raw === "__declined") skipped[field.id] = raw.slice(2);
          else updates[field.id] = parseFieldInput(field, raw);
        }
        if (!Object.keys(updates).length && !Object.keys(skipped).length) return;
        await onSave(updates, skipped);
        setDrafts({});
      } catch { setError(t("请检查填写内容。未保存的内容仍保留。", "Check your entries. Unsaved information is retained.")); }
    }}>
      <h1>{t("按模块填写", "Complete by module")}</h1>
      <p>{view.question?.text[locale] || t("核心问题已处理，可以查看初版报告，之后继续补充细节。", "Core questions are handled. View your initial report and add details later.")}</p>
      <p className="helper">{t("与聊天共用同一份资料。留空不会计为回答，也不会自动跳过。", "Uses the same profile as chat. Blank fields are neither answers nor skips.")}</p>
      <div className="intake-module-fields">{fields.map(field => {
        const id = `module-${field.id}`, draft = drafts[field.id] || "";
        const skipped = draft.startsWith("__");
        const options = (locale === "zh" ? field.options : field.options_en) || {};
        return <div className="intake-module-field" key={field.id}>
          <label htmlFor={id}>{fieldLabel(field, locale)}{field.unit ? ` · ${fieldUnit(field, locale)}` : ""}</label>
          {field.value_type === "enum" ? <select id={id} disabled={disabled || skipped} value={skipped ? "" : draft} onChange={e => set(field.id, e.target.value)}><option value="">{t("请选择", "Choose")}</option>{Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            : field.value_type === "enum_list" ? <fieldset id={id} disabled={disabled || skipped}><legend className="sr-only">{fieldLabel(field, locale)}</legend>{Object.entries(options).map(([value, label]) => <label key={value}><input type="checkbox" checked={draft.split("\n").includes(value)} onChange={e => set(field.id, (e.target.checked ? [...draft.split("\n"), value] : draft.split("\n").filter(v => v !== value)).filter(Boolean).join("\n"))}/>{label}</label>)}</fieldset>
            : field.value_type.endsWith("_list") ? <textarea id={id} rows={2} disabled={disabled || skipped} value={skipped ? "" : draft} onChange={e => set(field.id, e.target.value)}/>
            : <input id={id} type="number" min={field.minimum ?? undefined} max={field.maximum ?? undefined} step={field.value_type === "integer" ? 1 : "any"} disabled={disabled || skipped} value={skipped ? "" : draft} onChange={e => set(field.id, e.target.value)}/>}
          <select aria-label={`${fieldLabel(field, locale)} ${t("回答状态", "answer status")}`} value={skipped ? draft : ""} disabled={disabled} onChange={e => set(field.id, e.target.value)}>
            <option value="">{t("填写 / 稍后回答", "Enter / answer later")}</option><option value="__unknown">{t("不清楚 · 跳过", "Unknown · Skip")}</option><option value="__declined">{t("暂不提供 · 跳过", "Decline · Skip")}</option>
          </select>
        </div>;
      })}</div>
      {error && <p role="alert">{error}</p>}
      <div className="actions">{fields.length > 0 && <button className="button primary" disabled={disabled || !fields.some(f => drafts[f.id]?.trim())}>{t("保存本组回答 · 写入", "Save module answers · Write")}</button>}
        <button type="button" className="button secondary" disabled={disabled} onClick={onReport}>{t("查看初版报告", "View initial report")}</button></div>
    </form>
  </section>;
}
