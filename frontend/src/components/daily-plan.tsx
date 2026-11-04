"use client";
import { useState } from "react";
import { Download, Leaf } from "lucide-react";
import type { RecommendationRun } from "@/lib/types";
import { money } from "@/lib/display";

const units = { capsule: "粒", tablet: "片", sachet: "袋" };

export function frozenProductNames(run: RecommendationRun): Record<string, string> {
  const names: Record<string, string> = {};
  const products = run.manifest?.config_snapshots.find(s => s.filename === "products.json")?.content.products;
  if (Array.isArray(products)) for (const item of products) {
    if (item && typeof item === "object" && !Array.isArray(item) && typeof item.id === "string" && typeof item.name === "string") names[item.id] = item.name;
  }
  for (const line of run.daily_plan?.lines || []) names[line.sku_id] = line.name;
  return names;
}

export function PlanDownloads({ run, disabled = false }: { run: RecommendationRun; disabled?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (!run.daily_plan) return null;
  async function download(format: "json" | "csv") {
    setPending(true); setError("");
    try {
      const response = await fetch(`/backend/api/sessions/${encodeURIComponent(run.session_id)}/runs/${encodeURIComponent(run.id)}/plan?format=${format}`, { cache: "no-store" });
      if (!response.ok) throw new Error("暂时无法导出这份方案，请稍后重试。");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = `demo-daily-plan.${format}`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError((err as Error).message); }
    finally { setPending(false); }
  }
  return <div className="plan-downloads"><div className="actions">
    <button className="button secondary small" disabled={disabled || pending} onClick={() => void download("csv")}><Download size={15}/>下载方案表格</button>
    <button className="text-button" disabled={disabled || pending} onClick={() => void download("json")}>下载完整演示记录（JSON）</button>
  </div><p className="fine-print">导出仅供演示与核对，不是生产指令。完整记录包含本次已确认资料；历史文件会标明失效状态。</p>{error && <p role="alert" className="helper">{error}</p>}</div>;
}

export function DailyPlanDetails({ run }: { run: RecommendationRun }) {
  const plan = run.daily_plan;
  if (!plan) return <p className="notice subtle">此旧版记录没有每日数量与成分明细，保留原结果，不补填新数据。</p>;
  return <>
    <p className="muted">以下模拟组合每天相同，展示 {plan.days} 天的方案。</p>
    <div className="product-list">{plan.lines.map((line, index) => <article className="daily-product" key={line.sku_id}>
      <div className="product"><div className={`product-art tone-${index % 3}`} aria-hidden="true"><span>ABL</span><Leaf size={25}/><small>DEMO</small></div>
        <div className="product-info"><h3>{line.name}</h3><p className="daily-quantity">每日 {line.units_per_day} {units[line.form]} · {plan.days} 天共 {line.total_units} {units[line.form]}</p>
          {line.explanations.map((explanation, i) => <p key={i}>{explanation}</p>)}</div>
        <div className="product-price"><strong>{money(line.period_cost_cents)}</strong><span>/ {plan.days} 天</span></div></div>
      <details className="ingredient-detail"><summary>查看模拟成分与数量依据</summary>
        <p className="fine-print">标签每份为 {line.label_serving_units} {units[line.form]}；下表为每 {units[line.form]} 含量。所有含量和形式均为虚构测试资料。</p>
        <ul>{line.ingredients.map(i => <li key={i.ingredient_id}><span>{i.name}</span><strong>{i.amount_per_unit} {i.unit} / {units[line.form]}</strong><small>形式：{i.chemical_form}</small></li>)}</ul>
        <p>{line.quantity_policy.options.find(o => o.units_per_day === line.units_per_day)?.rationale}</p>
        <p className="fine-print">资料状态：模拟、未专业审核。{line.source.note}</p>
      </details>
    </article>)}</div>
    {plan.ingredient_totals.length > 0 && <details className="ingredient-totals"><summary>本次新增组合的每日成分合计</summary>
      <ul>{plan.ingredient_totals.map(i => <li key={`${i.ingredient_id}-${i.chemical_form}-${i.unit}`}><span>{i.name}</span><strong>{i.amount_per_day} {i.unit} / 天</strong></li>)}</ul>
      <p className="fine-print">只合计本方案，不包含饮食或已有补剂。此数值不表示个人需求量，也不代表安全性或功效已获验证。</p>
    </details>}
  </>;
}
