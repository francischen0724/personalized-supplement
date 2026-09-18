"use client";
import { useState } from "react";
import { ArrowUpRight, Check, Leaf, SlidersHorizontal } from "lucide-react";
import type { Config, Constraints, RecommendationRun, SessionView } from "@/lib/types";
import { exclusionCopy, insightTitles, money } from "@/lib/display";
import { Eyebrow, ProfileSummary } from "./shared";

export function BudgetEditor({ constraints, disabled, onOptimize }: { constraints: Constraints; disabled: boolean; onOptimize: (constraints: Constraints) => void }) {
  const [budget, setBudget] = useState(constraints.monthly_budget_cents == null ? "" : String(constraints.monthly_budget_cents / 100));
  const [count, setCount] = useState(String(constraints.max_products ?? 4));
  const [units, setUnits] = useState(constraints.max_daily_demo_units == null ? "" : String(constraints.max_daily_demo_units));
  const valid = (budget === "" || /^\d+(\.\d{1,2})?$/.test(budget) && Number.isSafeInteger(Math.round(Number(budget) * 100))) && /^\d+$/.test(count) && Number(count) <= 4 && (units === "" || /^\d+$/.test(units) && Number.isSafeInteger(Number(units)));
  return <section className="budget-card"><div className="section-heading"><h3><SlidersHorizontal size={17}/> 让方案适合你的预算</h3></div><p className="muted">调整限制后，重新选择模拟组合。</p>
    <label className="budget-label">每月预算（元）<div className="currency-input"><span>¥</span><input aria-label="每月预算（元）" type="text" inputMode="decimal" placeholder="不限制" disabled={disabled} value={budget} onChange={e => setBudget(e.target.value)}/></div></label>
    <div className="budget-presets"><button disabled={disabled} onClick={() => { setBudget("200"); onOptimize({ ...constraints, monthly_budget_cents: 20000 }); }}>控制在 ¥200 / 月<ArrowUpRight size={14}/></button><button disabled={disabled} onClick={() => { setBudget(""); onOptimize({ ...constraints, monthly_budget_cents: null }); }}>不限预算</button></div>
    <details className="advanced"><summary>更多组合偏好</summary><div className="advanced-fields"><label>最多商品数<select aria-label="最多商品数" value={count} disabled={disabled} onChange={e => setCount(e.target.value)}>{[0, 1, 2, 3, 4].map(n => <option value={n} key={n}>{n} 种</option>)}</select></label><label>每日演示份数上限<input aria-label="每日演示份数上限" type="number" min={0} step={1} placeholder="不限制" value={units} disabled={disabled} onChange={e => setUnits(e.target.value)}/></label></div></details>
    <button className="button primary full" disabled={disabled || !valid} onClick={() => onOptimize({ monthly_budget_cents: budget === "" ? null : Math.round(Number(budget) * 100), max_products: Number(count), max_daily_demo_units: units === "" ? null : Number(units) })}>重新配置组合</button>
    {!valid && <p className="helper">请填写非负预算（最多两位小数）和有效的整数限制。</p>}
  </section>;
}

export function Results({ run, session, config, disabled, onOptimize, onEdit, onDescribe }: { run: RecommendationRun; session: SessionView; config: Config; disabled: boolean; onOptimize: (constraints: Constraints) => void; onEdit: () => void; onDescribe: () => void }) {
  const products = run.selected_product_ids.map(id => config.catalog.products.find(p => p.id === id)).filter(p => p != null);
  return <div className="results"><div className="result-title"><Eyebrow>从你的信息，找到适合的选择</Eyebrow><h1>你的营养探索方案</h1><p className="lead">基于你已确认的日常信息，生成这一份 Demo 组合。</p><span className="pill"><Check size={13}/> 与当前信息一致</span></div>
    <div className="result-grid"><div className="result-main">
      <div className="surface"><ProfileSummary session={session} config={config} title="你的情况"/><div className="actions"><button className="button secondary small" disabled={disabled} onClick={onEdit}>修改我的信息</button><button className="text-button" disabled={disabled} onClick={onDescribe}>用一句话更新<ArrowUpRight size={15}/></button></div></div>
      <section className="surface lifestyle"><div className="section-heading"><h2><Leaf size={22}/> 先从日常做起</h2><span className="small-label">生活方式提示</span></div>
        {(run.insight_ids || []).length ? (run.insight_ids || []).map(id => <article className="insight" key={id}><h3>{insightTitles[id] || "日常观察"}</h3><p>{run.explanations?.[id] || "当前记录没有提供此项解释。"}</p></article>) : <p className="muted">当前已确认的信息未触发额外的生活方式提示。</p>}
      </section>
      <section className="surface pack-section"><div className="section-heading"><h2>已选 Demo 营养组合</h2><span className="pill neutral">{run.selected_product_ids.length} 种模拟商品</span></div>
        {!run.selected_product_ids.length ? <div className="empty-pack"><div className="icon-bubble"><Leaf size={28}/></div><h3>这一次，可以不添加。</h3><p>根据当前演示规则，没有需要加入的新增模拟补充剂。</p><small>这是当前信息与组合限制下的演示结果，不代表对营养状况的诊断。</small></div> : <div className="product-list">{products.map((p, index) => <article className="product" key={p.id}><div className={`product-art tone-${index % 3}`} aria-hidden="true"><span>知养</span><Leaf size={25}/><small>DEMO</small></div><div className="product-info"><h3>{p.name}</h3><span className="muted">{({ capsule: "胶囊", tablet: "片剂", sachet: "袋装" })[p.form]} · 模拟商品</span><p>{run.explanations?.[p.candidate_id] || "此商品由后端演示规则选入。"}</p></div><div className="product-price"><strong>{money(p.monthly_cost_cents)}</strong><span>/ 月</span></div></article>)}</div>}
        <div className="pack-total"><span>每月模拟总价</span><strong>{money(run.total_monthly_cost_cents)}<small> / 月</small></strong></div><p className="fine-print">价格、成分与份数均为模拟数据。本页面不提供实际服用剂量或购买服务。</p>
      </section>
      <details className="surface alternatives"><summary>其他候选为什么未选<span>{Object.keys(run.exclusions || {}).length} 项</span></summary><div>{Object.entries(run.exclusions || {}).map(([id, codes]) => <article key={id}><h3>{config.catalog.products.find(p => p.id === id)?.name || "历史模拟商品"}</h3><ul>{codes.map(code => <li key={code}>{exclusionCopy[code] || "后端未选入此项，详见演示记录。"}</li>)}</ul></article>)}</div></details>
    </div><aside className="result-aside"><BudgetEditor key={run.id} constraints={session.constraints} disabled={disabled} onOptimize={onOptimize}/><div className="aside-note"><Leaf size={20}/><h3>适合，比更多重要。</h3><p>组合可以随你的预算和日常变化而调整。每次修改，都会重新评估。</p></div></aside></div>
  </div>;
}
