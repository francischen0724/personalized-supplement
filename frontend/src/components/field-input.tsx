"use client";
import { useId } from "react";
import { Check } from "lucide-react";
import type { FieldSpec, FormValue } from "@/lib/types";

export function FieldInput({ field, value, onChange, disabled = false }: { field: FieldSpec; value: FormValue; onChange: (value: FormValue) => void; disabled?: boolean }) {
  const id = useId();
  const options = Object.entries(field.options || {});
  if (field.value_type === "integer" || field.value_type === "number") return <div className="number-field">
    <input id={id} aria-label={field.label} type="number" inputMode="decimal" disabled={disabled} min={field.minimum ?? undefined} max={field.maximum ?? undefined} step={field.value_type === "integer" ? 1 : 0.1} value={typeof value === "number" ? value : ""} placeholder="请填写" onChange={e => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />
    <span>{field.id === "age" ? "周岁" : field.id === "sleep_hours" ? "小时 / 晚" : "次 / 周"}</span>
  </div>;
  if (field.value_type === "enum" || field.value_type === "boolean") {
    const choices: [string, string][] = field.value_type === "boolean" ? [["true", "是"], ["false", "否"]] : options;
    return <div className="choices" role="radiogroup" aria-label={field.label}>{choices.map(([key, label]) => <label className={`choice ${String(value) === key ? "selected" : ""}`} key={key}>
      <input type="radio" name={id} checked={String(value) === key} disabled={disabled} onChange={() => onChange(field.value_type === "boolean" ? key === "true" : key)} /><span className="choice-mark"><Check size={13} /></span><span>{label}</span>
    </label>)}</div>;
  }
  const list = Array.isArray(value) ? value : undefined;
  if (field.value_type === "enum_list") return <div className="choices" role="group" aria-label={field.label}>
    {options.map(([key, label]) => <label className={`choice ${list?.includes(key) ? "selected" : ""}`} key={key}><input type="checkbox" checked={Boolean(list?.includes(key))} disabled={disabled} onChange={() => {
      const next = list?.includes(key) ? list.filter(v => v !== key) : [...(list || []), key];
      onChange(next.length ? next : undefined);
    }} /><span className="choice-mark square"><Check size={13} /></span><span>{label}</span></label>)}
    {(field.min_items || 0) === 0 && <label className={`choice ${list?.length === 0 ? "selected" : ""}`}><input type="checkbox" checked={list?.length === 0} disabled={disabled} onChange={() => onChange(list?.length === 0 ? undefined : [])} /><span className="choice-mark square"><Check size={13} /></span><span>没有</span></label>}
  </div>;
  return <div className="string-list" role="group" aria-label={field.label}>
    <div className="choices compact"><label className={`choice ${list?.length === 0 ? "selected" : ""}`}><input type="radio" name={id} checked={list?.length === 0} disabled={disabled} onChange={() => onChange([])} /><span className="choice-mark"><Check size={13} /></span><span>没有</span></label>
      <label className={`choice ${list && list.length > 0 ? "selected" : ""}`}><input type="radio" name={id} checked={Boolean(list && list.length > 0)} disabled={disabled} onChange={() => onChange([""])} /><span className="choice-mark"><Check size={13} /></span><span>填写名称</span></label></div>
    {list && list.length > 0 && <><label htmlFor={id}>{field.label}（多个名称可用逗号分隔）</label><textarea id={id} disabled={disabled} rows={3} placeholder="请填写名称" value={list.join("，")} onChange={e => onChange(e.target.value.split(/[,，\n]/).map(s => s.trim()))} /></>}
  </div>;
}
