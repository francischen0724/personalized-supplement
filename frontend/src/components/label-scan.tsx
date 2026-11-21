"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Check, Edit3, ImageUp, RotateCcw } from "lucide-react";

/**
 * Label photo → supplement facts (demo, display only). The model reads what is printed;
 * the server checks the numbers; nothing is calculated or recommended from it. Confirming
 * records the closest demo product as "already taking", which the pack's existing
 * overlap rule then respects. Photos are sent once for reading and not stored.
 */
type Ingredient = { name: string; amount: string | null; unit: string | null; daily_value_percent: string | null; confidence: "clear" | "check" };
export type LabelFacts = {
  readable: boolean; product_name: string | null; brand: string | null; form: string | null;
  serving: { amount: string | null; unit: string | null }; servings_per_container: string | null;
  suggested_use: string | null; ingredients: Ingredient[]; notes: string | null;
};
export type LabelIdentity = { name: string; ingredients: string[] };
export type LabelScanResult = { extraction: LabelFacts; matches: string[][]; best_product_id: string | null; provider: string; model?: string | null };
type Product = { id: string; name: string };

export const LABEL_SAMPLES = [
  { id: "magnesium", name: "甘氨酸镁（示例）" },
  { id: "fish_oil", name: "鱼油（示例）" },
  { id: "multi", name: "复合维生素（示例）" },
];
const FORMS: Record<string, string> = { tablet: "片剂", capsule: "胶囊", softgel: "软胶囊", powder: "粉剂", liquid: "液体", gummy: "软糖", sachet: "袋装", other: "其他剂型" };
const MAX_SIDE = 1600;

/** Photos are shrunk before upload: labels stay readable and uploads stay small. */
async function shrink(file: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const ratio = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (ratio === 1 && file.size < 1_500_000 && /jpeg|png|webp/.test(file.type)) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * ratio); canvas.height = Math.round(bitmap.height * ratio);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob ?? file), "image/jpeg", 0.86));
  } catch { return file; }
}

export async function readLabel(sessionId: string, image: Blob, sample?: string): Promise<LabelScanResult> {
  const type = (image.type || "image/jpeg").split(";")[0];
  let response: Response;
  try {
    response = await fetch(`/backend/api/sessions/${encodeURIComponent(sessionId)}/label-scan`, { method: "POST", headers: { "Content-Type": type, ...(sample ? { "X-Label-Sample": sample } : {}) }, body: image });
  } catch { throw new Error("暂时连不上服务，请稍后再试。"); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.detail?.message === "string" ? data.detail.message : "这张照片暂时没读出来，可以换个角度重拍。");
  return data as LabelScanResult;
}

type State = { phase: "idle" } | { phase: "reading"; preview: string } | { phase: "done"; preview: string; result: LabelScanResult } | { phase: "error"; preview?: string; message: string };

export function LabelScan({ sessionId, disabled, note, catalog = [], packProductIds = [], onConfirm }: {
  sessionId: string; disabled: boolean; note?: string; catalog?: Product[]; packProductIds?: string[]; onConfirm: (label: LabelIdentity) => void;
}) {
  const [state, setState] = useState<State>({ phase: "idle" });
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const previews = useRef<string[]>([]);
  useEffect(() => () => { previews.current.forEach(url => URL.revokeObjectURL?.(url)); }, []);

  async function scan(image: Blob, sample?: string) {
    const preview = typeof URL.createObjectURL === "function" ? URL.createObjectURL(image) : "";
    if (preview) previews.current.push(preview);
    setEditing(false); setEdits({});
    setState({ phase: "reading", preview });
    try {
      const result = await readLabel(sessionId, await shrink(image), sample);
      setState(result.extraction.readable ? { phase: "done", preview, result } : { phase: "error", preview, message: "这张照片里没找到营养成分表，可以对准瓶身背面重拍。" });
    } catch (failure) {
      setState({ phase: "error", preview, message: failure instanceof Error ? failure.message : "这张照片暂时没读出来，可以换个角度重拍。" });
    }
  }
  async function sampleScan(id: string) {
    try {
      const response = await fetch(`/labels/sample-${id}.png`);
      const blob = await response.blob();
      await scan(blob.type ? blob : new Blob([blob], { type: "image/png" }), id);
    } catch { setState({ phase: "error", message: "示例标签没加载出来，请稍后再试。" }); }
  }
  const picker = (capture: boolean) => <label className={`button ${capture ? "primary" : "secondary"} small label-pick`}>
    {capture ? <Camera size={15} aria-hidden="true"/> : <ImageUp size={15} aria-hidden="true"/>}{capture ? "拍照" : "从相册选"}
    <input type="file" accept="image/jpeg,image/png,image/webp" {...(capture ? { capture: "environment" } : {})} disabled={disabled}
      onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void scan(file); }}/>
  </label>;

  return <section id="label-scan" className={`connector-card feature-card label-scan ${state.phase}`} aria-labelledby="label-scan-title">
    <span className="feature-icon" aria-hidden="true"><Camera size={22}/></span>
    <div className="feature-body">
    <h3 id="label-scan-title" className="feature-title">已经在吃补剂了吗？</h3>
    {state.phase === "idle" && <div className="label-capture">
      <p className="feature-text">拍一下瓶身背面的营养成分表，营养包里重复的会自动去掉，不用重复买。</p>
      <div className="label-actions">{picker(true)}{picker(false)}</div>
      <div className="connector-samples" role="group" aria-label="示例标签"><span className="connector-hint">没带瓶子？试试示例：</span>
        {LABEL_SAMPLES.map(sample => <button type="button" key={sample.id} disabled={disabled} onClick={() => void sampleScan(sample.id)}>{sample.name}</button>)}
      </div>
      <p className="connector-hint">拍清楚成分和每份含量那一块就行。照片只用来读取，不保存。</p>
    </div>}
    {state.phase === "reading" && <div className="label-reading" role="status" aria-live="polite">
      <div className="label-photo">{state.preview && <img src={state.preview} alt="正在读取的标签照片"/>}<span className="label-scan-line" aria-hidden="true"/></div>
      <div className="label-skeleton"><span/><span/><span/><span/><p className="connector-hint">正在读取成分表…</p></div>
    </div>}
    {state.phase === "error" && <div className="label-error" role="alert">
      <p>{state.message}</p>
      <button type="button" className="text-button" onClick={() => setState({ phase: "idle" })}><RotateCcw size={14} aria-hidden="true"/>重新拍</button>
    </div>}
    {state.phase === "done" && <LabelFactsCard result={state.result} preview={state.preview} catalog={catalog} packProductIds={packProductIds}
      editing={editing} edits={edits} disabled={disabled}
      onEdit={() => setEditing(value => !value)} onChange={(index, value) => setEdits(previous => ({ ...previous, [index]: value }))}
      onRetake={() => setState({ phase: "idle" })}
      onConfirm={() => onConfirm({ name: state.result.extraction.product_name || "未标明品名的补剂", ingredients: state.result.extraction.ingredients.map(i => i.name) })}/>}
    {note && <p className="connector-done" role="status">{note}</p>}
    </div>
  </section>;
}

function LabelFactsCard({ result, preview, catalog, packProductIds, editing, edits, disabled, onEdit, onChange, onRetake, onConfirm }: {
  result: LabelScanResult; preview: string; catalog: Product[]; packProductIds: string[]; editing: boolean; edits: Record<number, string>; disabled: boolean;
  onEdit: () => void; onChange: (index: number, value: string) => void; onRetake: () => void; onConfirm: () => void;
}) {
  const facts = result.extraction;
  const names = new Map(catalog.map(p => [p.id, p.name]));
  const serving = [facts.form && FORMS[facts.form], facts.serving.amount && `每份 ${facts.serving.amount}${facts.serving.unit ? ` ${facts.serving.unit}` : ""}`, facts.servings_per_container && `每瓶 ${facts.servings_per_container} 份`].filter(Boolean).join(" · ");
  const needsCheck = facts.ingredients.some(item => item.confidence === "check");
  return <div className="label-result">
    <div className="label-result-head">
      {preview && <img className="label-thumb" src={preview} alt="标签照片"/>}
      <div>
        <p className="label-product">{facts.product_name || "未识别出品名"}</p>
        <p className="connector-hint">{[facts.brand, serving].filter(Boolean).join(" · ")}</p>
        {facts.suggested_use && <p className="connector-hint">标签用法：{facts.suggested_use}</p>}
      </div>
    </div>
    <table className="label-facts">
      <thead><tr><th scope="col">成分</th><th scope="col">每份</th><th scope="col">%NRV/DV</th></tr></thead>
      <tbody>{facts.ingredients.map((item, index) => {
        const overlap = (result.matches[index] ?? []).find(id => packProductIds.includes(id));
        const amount = edits[index] ?? (item.amount ? `${item.amount} ${item.unit ?? ""}`.trim() : "");
        return <tr key={`${item.name}:${index}`} className={item.confidence} style={{ animationDelay: `${index * 120}ms` }}>
          <td>
            <span className={`label-dot ${item.confidence}`} aria-label={item.confidence === "clear" ? "看得清" : "请核对"}/>{item.name}
            {overlap && <span className="label-note overlap">和营养包里的「{names.get(overlap) ?? overlap}」成分重复</span>}
            {item.confidence === "check" && !edits[index] && <span className="label-note check">看不太清，请核对</span>}
          </td>
          <td>{editing ? <input aria-label={`${item.name}每份含量`} value={amount} placeholder="例如 8 mg" onChange={e => onChange(index, e.target.value)}/> : amount || <span className="label-missing">—</span>}</td>
          <td>{item.daily_value_percent ? `${item.daily_value_percent}%` : "—"}</td>
        </tr>;
      })}</tbody>
    </table>
    {facts.notes && <p className="connector-hint">拍摄提示：{facts.notes}</p>}
    <div className="label-actions">
      <button type="button" className="button primary small" disabled={disabled || !facts.ingredients.length} onClick={onConfirm}><Check size={15} aria-hidden="true"/>确认，记为我在吃的</button>
      <button type="button" className="text-button" aria-pressed={editing} onClick={onEdit}><Edit3 size={14} aria-hidden="true"/>{editing ? "改好了" : "修改数值"}</button>
      <button type="button" className="text-button" onClick={onRetake}><RotateCcw size={14} aria-hidden="true"/>重新拍</button>
      <span className="label-legend"><span className="label-dot clear"/>看得清{needsCheck && <><span className="label-dot check"/>请核对</>}</span>
    </div>
    <p className="connector-note">数值来自标签识别，只做展示，不做推荐或计算。</p>
  </div>;
}
