"use client";
import { useState } from "react";
import type { Config, FormValue, SessionView } from "@/lib/types";
import { observation, validInput } from "@/lib/display";
import { FieldInput } from "./field-input";
import { Arrow, Eyebrow } from "./shared";

export function ProfileEditor({ config, session, disabled, fallback = false, onSave, onCancel }: { config: Config; session: SessionView; disabled: boolean; fallback?: boolean; onSave: (updates: Record<string, FormValue>, kind: string) => void; onCancel: () => void }) {
  const [values, setValues] = useState<Record<string, FormValue>>({});
  const [enabled, setEnabled] = useState<string[]>([]);
  const [kind, setKind] = useState("correction");
  const valid = enabled.length > 0 && enabled.every(id => validInput(config.fields.fields.find(f => f.id === id)!, values[id]));
  return <section className="surface"><Eyebrow>{fallback ? "手动整理，也可以继续" : "你的信息，由你确认"}</Eyebrow><h1>{fallback ? "把刚才的描述补充到这里" : "更新你的情况"}</h1><p className="lead">选择需要填写或修改的项目，再确认内容。未选择的项目将保留原状。</p>
    {fallback && <div className="notice amber">手动保存将取代这次未成功整理的描述。请填写你希望保留的信息。</div>}
    <div className="edit-list">{config.fields.fields.map(field => {
      const checked = enabled.includes(field.id);
      return <div className={`edit-row ${checked ? "editing" : ""}`} key={field.id}><label className="edit-toggle"><input type="checkbox" checked={checked} disabled={disabled} onChange={() => {
        setEnabled(s => checked ? s.filter(id => id !== field.id) : [...s, field.id]);
        if (!checked) { const prior = session.assessment.profile.fields?.[field.id]; setValues(s => ({ ...s, [field.id]: prior?.status === "known" && prior.confirmed ? prior.value as FormValue : undefined })); }
      }}/><span>{field.label}</span><small>{observation(field, session.assessment.profile.fields?.[field.id])}</small></label>
        {checked && <div className="edit-input"><FieldInput field={field} value={values[field.id]} onChange={v => setValues(s => ({ ...s, [field.id]: v }))} disabled={disabled}/></div>}
      </div>;
    })}</div>
    <label className="select-label">修改原因<select value={kind} disabled={disabled} onChange={e => setKind(e.target.value)}><option value="correction">更正或补充信息</option><option value="life_change">最近生活发生了变化</option></select></label>
    <div className="actions"><button className="button primary" disabled={disabled || !valid} onClick={() => onSave(Object.fromEntries(enabled.map(id => [id, values[id]])), kind)}>保存并重新评估<Arrow/></button><button className="button ghost" disabled={disabled} onClick={onCancel}>返回</button></div>
  </section>;
}
