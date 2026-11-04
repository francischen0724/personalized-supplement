"use client";
import { useState } from "react";
import { CheckCheck, PencilLine } from "lucide-react";
import type { Config, FormValue, PendingProposal, ConfirmRequest } from "@/lib/types";
import { observation, validInput } from "@/lib/display";
import { FieldInput } from "./field-input";
import { Arrow, Eyebrow } from "./shared";

type Confirmation = Pick<ConfirmRequest, "proposal_id" | "edits" | "resolutions" | "kind">;
export function ConfirmationCard({ proposal, config, disabled, onConfirm, onReject }: { proposal: PendingProposal; config: Config; disabled: boolean; onConfirm: (payload: Confirmation) => void; onReject: () => void }) {
  const [choices, setChoices] = useState<Record<string, "keep_existing" | "use_proposed" | "edit">>({});
  const [edits, setEdits] = useState<Record<string, FormValue>>({});
  const [kind, setKind] = useState<"correction" | "life_change">("correction");
  const fields = config.fields.fields.filter(f => f.id in proposal.update.fields);
  const conflicts = Object.keys(proposal.conflicts || {});
  const valid = conflicts.every(id => choices[id]) && fields.every(f => choices[f.id] !== "edit" || validInput(f, edits[f.id]));
  function submit() {
    const finalEdits: Confirmation["edits"] = {};
    const resolutions: Confirmation["resolutions"] = {};
    for (const field of fields) {
      if (choices[field.id] === "edit") finalEdits[field.id] = edits[field.id]!;
      else if (proposal.conflicts?.[field.id]) resolutions[field.id] = choices[field.id] as "keep_existing" | "use_proposed";
    }
    onConfirm({ proposal_id: proposal.id, edits: finalEdits, resolutions, kind });
  }
  return <section className="surface confirmation"><Eyebrow>先理解，再继续</Eyebrow><h1>这是我理解的信息</h1><p className="lead">AI 已整理出 {fields.length} 项信息。请确认是否准确，有不确定的地方，我们会继续了解。</p>
    {conflicts.length > 0 && <div className="notice amber"><strong>我们发现你的新描述与之前的信息不同。</strong><p>请逐项决定更新、保留或自行修改，不会自动覆盖之前的信息。</p></div>}
    <div className="understanding-list">{fields.map(field => {
      const value = proposal.update.fields[field.id]; const conflict = proposal.conflicts?.[field.id];
      return <article className={`understanding-row ${conflict ? "has-conflict" : ""}`} key={field.id}>
        <div className="understanding-top"><span className="field-label">{field.label}</span><span className={`pill ${value.status !== "known" ? "amber" : ""}`}>{value.status === "known" ? "待你确认" : "仍需了解"}</span></div>
        <strong className="understood-value">{observation(field, value)}</strong>
        {proposal.quotes?.[field.id] && <details className="quote-source"><summary>查看原文依据</summary><blockquote>“{proposal.quotes[field.id]}”</blockquote></details>}
        {conflict && <><div className="previous-value">之前的信息：{observation(field, conflict.previous)}</div><div className="resolution-options" role="radiogroup" aria-label={`${field.label}的信息处理`}>
          {([["use_proposed", "更新为新的情况"], ["keep_existing", "保留之前的信息"], ["edit", "我自己修改"]] as const).map(([key, label]) => <label key={key}><input type="radio" name={`resolve-${field.id}`} disabled={disabled} checked={choices[field.id] === key} onChange={() => { setChoices(s => ({ ...s, [field.id]: key })); if (key === "edit") setEdits(s => ({ ...s, [field.id]: value.status === "known" ? value.value as FormValue : undefined })); }} />{label}</label>)}
        </div></>}
        {!conflict && choices[field.id] !== "edit" && <button className="text-button" disabled={disabled} onClick={() => { setChoices(s => ({ ...s, [field.id]: "edit" })); setEdits(s => ({ ...s, [field.id]: value.status === "known" ? value.value as FormValue : undefined })); }}><PencilLine size={14} />修改这一项</button>}
        {choices[field.id] === "edit" && <div className="inline-editor"><FieldInput field={field} value={edits[field.id]} onChange={v => setEdits(s => ({ ...s, [field.id]: v }))} disabled={disabled} />{!conflict && <button className="text-button" onClick={() => setChoices(s => { const next = { ...s }; delete next[field.id]; return next; })} disabled={disabled}>取消修改</button>}</div>}
      </article>;
    })}</div>
    {conflicts.length > 0 && <label className="select-label">这次修改属于<select value={kind} disabled={disabled} onChange={e => setKind(e.target.value as typeof kind)}><option value="correction">更正之前的描述</option><option value="life_change">最近生活发生了变化</option></select></label>}
    <div className="notice subtle"><CheckCheck size={18}/><p>确认后的明确事实才会用于评估；信息齐全时生成方案，模糊信息继续追问。</p></div>
    <div className="actions"><button className="button primary" disabled={disabled || !valid} onClick={submit}>确认并继续<Arrow /></button><button className="button ghost" disabled={disabled} onClick={onReject}>放弃这次整理</button></div>
    {!valid && conflicts.length > 0 && <p className="helper">请处理全部信息差异，并填写有效的修改值。</p>}
  </section>;
}
