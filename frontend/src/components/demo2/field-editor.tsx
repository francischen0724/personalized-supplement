"use client";
import { useState } from "react";
import { fieldLabel, fieldUnit, parseFieldInput, type IntakeField, type Locale } from "@/lib/demo2";

export function FieldEditor({ field, value, locale, disabled, onSave, onClose }: {
  field: IntakeField; value: unknown; locale: Locale; disabled: boolean;
  onSave: (value: unknown) => Promise<void>; onClose: () => void;
}) {
  const [draft, setDraft] = useState(Array.isArray(value) ? value.join("\n") : value == null ? "" : String(value));
  const [error, setError] = useState(false);
  const options = (locale === "zh" ? field.options : field.options_en) || {};
  const id = `d2-input-${field.id}`;
  const list = draft.split("\n").filter(Boolean);
  return <form className="d2-editor" onSubmit={async e => {
    e.preventDefault(); setError(false);
    try { await onSave(parseFieldInput(field, draft)); } catch { setError(true); }
  }}>
    <label htmlFor={id}>{fieldLabel(field, locale)}{field.unit ? ` · ${fieldUnit(field, locale)}` : ""}</label>
    {field.value_type === "enum" ? <select id={id} value={draft} onChange={e => setDraft(e.target.value)} disabled={disabled}>
      <option value="">{locale === "zh" ? "请选择" : "Choose"}</option>
      {Object.entries(options).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select> : field.value_type === "enum_list" ? <fieldset id={id} className="d2-checks">
      <legend className="sr-only">{fieldLabel(field, locale)}</legend>
      {Object.entries(options).map(([key, label]) => <label key={key}><input type="checkbox" checked={list.includes(key)} disabled={disabled}
        onChange={e => setDraft((e.target.checked ? [...list, key] : list.filter(v => v !== key)).join("\n"))} />{label}</label>)}
    </fieldset> : field.value_type.endsWith("_list") ? <textarea id={id} value={draft} rows={3} disabled={disabled}
      placeholder={locale === "zh" ? "每项一行，按实际情况填写" : "One item per line, in your own words"}
      onChange={e => setDraft(e.target.value)} /> : <input id={id} type="number" value={draft} disabled={disabled}
      min={field.minimum ?? undefined} max={field.maximum ?? undefined} step={field.value_type === "integer" ? 1 : "any"}
      onChange={e => setDraft(e.target.value)} />}
    {error && <p role="alert" className="d2-error">{locale === "zh" ? "请检查选项或数值范围，未保存的内容仍在这里。" : "Check the selection or range. Your unsaved entry is retained."}</p>}
    <div className="actions"><button type="submit" className="button primary small" disabled={disabled || !draft.trim()}>{locale === "zh" ? "保存 · 写入" : "Save · Write"}</button>
      <button type="button" className="button secondary small" onClick={onClose} disabled={disabled}>{locale === "zh" ? "取消" : "Cancel"}</button></div>
  </form>;
}
