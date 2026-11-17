import { fieldLabel, type Copy, type IntakeConfig, type IntakePlan, type Locale } from "@/lib/demo2";

type Insight = { rule_id: string; kind: string; message: Copy; source_ids: string[]; field_ids: string[] };
type Product = { id: string; name: Copy; daily_demo_units: number; cost_30_days_cents: number; rule_ids: string[] };
export function PlanCard({ plan, config, locale, sessionId, historical = false }: {
  plan: IntakePlan; config: IntakeConfig; locale: Locale; sessionId: string; historical?: boolean;
}) {
  const insights = plan.insights as unknown as Insight[];
  const products = plan.products as unknown as Product[];
  return <section className={`report-block d2-plan ${plan.status}`} aria-label={locale === "zh" ? "模拟初步方案" : "Simulated initial plan"}>
    <div className="d2-eyebrow">{historical ? (locale === "zh" ? "历史快照 · 不代表当前画像" : "Historical snapshot · Not your current profile") : (locale === "zh" ? "你的初步整理" : "Your initial overview")}</div>
    <h2>{plan.status === "ready" ? (locale === "zh" ? "从了解自己开始。" : "Start with understanding.") : plan.status === "review" ?
      (locale === "zh" ? "这一步，需要专业确认。" : "This step needs professional review.") : (locale === "zh" ? "先保留已经知道的。" : "Keep what we know so far.")}</h2>
    <p>{plan.summary[locale]}</p>
    {plan.missing_fields.length > 0 && <div className="d2-note"><strong>{locale === "zh" ? "尚未明确 / 需要调整" : "Unresolved / needs adjustment"}</strong><p>
      {plan.missing_fields.map(id => { const f = config.fields.find(f => f.id === id); return f ? fieldLabel(f, locale) : id; }).join(locale === "zh" ? "、" : ", ")}
    </p></div>}
    {insights.map(insight => <article key={insight.rule_id} className="d2-insight"><p>{insight.message[locale]}</p>
      <details><summary>{locale === "zh" ? "查看对应信息与模拟依据" : "View inputs and simulation references"}</summary>
        <p>{insight.field_ids.map(id => { const f = config.fields.find(f => f.id === id); return f ? fieldLabel(f, locale) : id; }).join(" · ")}</p>
        <p>{locale === "zh" ? "下列来源提供背景；当前匹配逻辑由模拟框架定义，尚未经公司营养规则审核。" : "These references provide background. Matching follows the simulation framework and has not been approved as company nutrition rules."}</p>
        {insight.source_ids.map(id => { const source = config.sources.find(s => s.id === id); return source ? <div key={id}>
          {/^https?:\/\//.test(source.url) ? <a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a> : source.title}
        </div> : null; })}
      </details>
    </article>)}
    {products.length > 0 && <div className="d2-products"><h3>{locale === "zh" ? "模拟组合展示" : "Fictional pack preview"}</h3>
      {products.map(product => <div className="d2-product" key={product.id}><div><strong>{product.name[locale]}</strong><small>{locale === "zh" ? `每天 ${product.daily_demo_units} 个演示单位 · 非实际用量` : `${product.daily_demo_units} demo units/day · Not an actual dose`}</small></div><span>¥{(product.cost_30_days_cents / 100).toFixed(2)}</span></div>)}
      <div className="d2-total"><span>{locale === "zh" ? "30天模拟商品金额" : "30-day fictional product cost"}</span><strong>¥{(plan.total_cents / 100).toFixed(2)}</strong></div>
      <small>{locale === "zh" ? "仅新增商品，不含已有补剂、税费和运费。" : "New products only; excludes existing supplements, tax and shipping."}</small>
    </div>}
    {plan.status === "ready" && !products.length && <div className="d2-note">{locale === "zh" ? "本次没有新增商品。可能没有适用候选，或预算、份数、偏好限制了选择；无需为凑满预算而添加。" : "No products added. There may be no applicable candidates, or budget, unit limits or preferences exclude them. There is no need to fill the budget."}</div>}
    <footer><small>{plan.created_at.slice(0, 10)} · {locale === "zh" ? "模拟规则" : "Simulation rules"} {plan.config_version}</small>
      <a href={`/backend/api/demo2/sessions/${sessionId}/plans/${plan.id}/export`} download>{locale === "zh" ? "下载方案记录" : "Download plan record"} ↓</a></footer>
  </section>;
}
