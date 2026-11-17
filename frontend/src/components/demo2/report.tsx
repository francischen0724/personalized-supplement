"use client";

import { useEffect, useState } from "react";
import { Camera, Download, MessageCircle, Watch, X } from "lucide-react";
import { CART_DAYS, useCart } from "@/lib/cart";
import { fieldLabel, fieldValue, type Copy, type IntakePlan, type IntakeView, type Locale } from "@/lib/demo2";
import { PackGlyph, ProductArt } from "../art";
import { PlanCard } from "./plan";
import { ReferenceLibrary } from "../nutrition-report";
import demoData from "@/lib/demo-data.json";

type Product = { id: string; name: Copy; daily_demo_units: number; cost_30_days_cents: number; sku?: { form?: "capsule" | "tablet" | "sachet"; quantity_policy?: { options: { units_per_day: number; candidate_ids: string[] }[] } } };
type Decision = { candidate_id: string; status: string; message: Copy; source_ids: string[] };
type Insight = { rule_id: string; kind: string; message: Copy; source_ids: string[] };

/** Same report/cart presentation and cart state as 1.0, fed by the Demo 2 assessment. */
export function Demo2Report({ view, plan, locale, disabled, cartOpen, onCloseCart, onChat, onEdit, onGenerate }: {
  view: IntakeView; plan: IntakePlan | null; locale: Locale; disabled: boolean; cartOpen: boolean;
  onCloseCart: () => void; onChat: () => void; onEdit: (id: string) => void; onGenerate: () => void;
}) {
  const t = (zh: string, en: string) => locale === "zh" ? zh : en;
  const cart = useCart(plan?.id);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (!cartOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onCloseCart(); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [cartOpen, onCloseCart]);
  const products = (plan?.products || []) as unknown as Product[];
  const kept = products.filter(p => !cart.state.skipped.includes(p.id));
  const cost = (p: Product) => Math.round(p.cost_30_days_cents * cart.state.days / 30);
  const total = kept.reduce((sum, p) => sum + cost(p), 0);
  const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;
  const profile = view.profile.fields || {};
  const known = view.config.fields.filter(f => profile[f.id]?.status === "known");
  const goals = view.config.fields.find(f => f.id === "goals");
  const decisions = (plan?.candidate_decisions || []) as unknown as Decision[];
  const insights = ((plan?.insights || []) as unknown as Insight[]).filter(i => i.kind === "insight" && i.rule_id !== "R_SUPPLEMENTS_STATUS");
  function profileFields(ids: string[]) {
    return <dl className="goal-observations">{ids.map(id => {
      const field = view.config.fields.find(f => f.id === id);
      if (!field) return null;
      const value = profile[id];
      return <div key={id}><dt>{fieldLabel(field, locale)}</dt><dd>{value?.status === "known" ? fieldValue(field, value.value, locale) : view.skipped[id] ? t("已跳过 · 保持未知", "Skipped · Still unknown") : t("待补充", "To clarify")} <button className="text-button" disabled={disabled} onClick={() => onEdit(id)}>{t("修改", "Edit")}</button></dd></div>;
    })}</dl>;
  }
  return <div className="nutrition-report intake-report" id="intake-personal-report">
    <header className="report-head"><h1>{t("个人营养报告", "Your nutrition report")}</h1>
      <p>{t(`根据本次评估已记录的 ${known.length} 项信息整理，可继续补充与更新。`, `Based on ${known.length} saved fields from this assessment. Continue adding information anytime.`)}</p>
      <div className="report-head-actions"><button className="button secondary small" onClick={onChat}><MessageCircle size={16}/>{t("继续聊天补充", "Continue the conversation")}</button>
        {plan && <a className="button ghost small" href={`/backend/api/demo2/sessions/${view.id}/plans/${plan.id}/export`} download><Download size={16}/>{t("保存方案记录", "Save plan record")}</a>}</div>
    </header>
    {(!plan || plan.status !== "ready") && <section className="intake-report-status" role="status">
      <p>{view.pending_input ? t("上一条信息还没有处理完成。已保存的资料仍在，请回到聊天重试或放弃那条输入。", "Your last message is still unresolved. Saved information is retained; return to chat to retry or discard it.") : plan?.summary[locale] || t("资料已更新，报告内容已保留。生成新方案后，营养包会同步更新。", "Your profile has changed. The report is retained; generate a new plan to update your pack.")}</p>
      {plan?.missing_fields?.length ? <p>{t("还需了解：", "Still to clarify: ")}{plan.missing_fields.map(id => { const f = view.config.fields.find(f => f.id === id); return f ? fieldLabel(f, locale) : id; }).join(locale === "zh" ? "、" : ", ")}</p> : null}
      <button className="text-button" onClick={onChat}>{t("回到聊天继续", "Continue in chat")}</button>
    </section>}
    <div className="report-layout"><div className="report-main">
      <section id="report-overview" className="report-label"><h2>{t("你的生活节奏", "Your routine")}</h2>
        <p className="report-label-note">{t("四项等权的生活习惯演示分，不是健康诊断。", "Four equally weighted habit dimensions; not a health diagnosis.")}</p>
        <div className="label-score"><span>{t("生活习惯演示分", "Lifestyle demo score")}</span><span><strong>—</strong><small> / 100</small></span></div>
        {[["饮食习惯", "Eating habits"], ["作息感受", "Rest"], ["活动频率", "Activity"], ["情绪感受", "Mood"]].map(([zh, en]) => <div className="label-row" key={en}><span>{t(zh, en)}</span><span className="label-bar"/><strong>{t("待补充", "Not assessed")}</strong></div>)}
        <p className="report-label-foot">{t("Demo 1 的评分原始题尚未接入本次评估，暂不计算分项和总分。睡眠时长不等于睡眠自评分，运动天数也不等于运动次数。", "The original Demo 1 scoring questions are not connected to this assessment yet. Scores remain unavailable: sleep duration is not a sleep rating, and active days are not exercise sessions.")}</p>
        <details className="report-method"><summary>{t("这些分数如何计算？", "How are scores calculated?")}</summary><p>{t("沿用 Demo 1：饮食按水果、蔬菜和食物多样性计算；作息和情绪按各自1–5自评分乘20；活动按每周运动次数乘20、最高100。四项齐全才计算平均总分；缺项不填零。", "Demo 1 uses fruit, vegetables and variety for diet; 1–5 ratings times 20 for rest and mood; weekly exercise sessions times 20, capped at 100, for activity. The overall mean requires all four dimensions. Missing values are not zero.")}</p></details>
        {["diet_type", "sleep_hours", "activity_days", "fish", "fortified_foods"].map(id => {
          const field = view.config.fields.find(f => f.id === id); if (!field) return null;
          const value = profile[id];
          return <div className="label-row intake-routine-row" key={id}><span>{fieldLabel(field, locale)}</span><span className="label-row-note">{value?.status === "known" ? fieldValue(field, value.value, locale) : view.skipped[id] ? t("已跳过 · 保持未知", "Skipped · Unknown") : t("待补充", "To clarify")}</span><button className="text-button" disabled={disabled} onClick={() => onEdit(id)}>{t("修改", "Edit")}</button></div>;
        })}
        <p className="report-label-foot">{t("沿用生活节奏概览。当前展示自述资料；生活习惯演示分与营养推荐分开。", "A routine overview based on your statements. Habit demo scores are separate from nutrition recommendations.")}</p>
        <details className="report-method"><summary>{t("查看我的资料与评估状态", "Profile and assessment status")}</summary>{profileFields(known.map(f => f.id))}<p>{t(`画像版本 ${view.profile.version} · 模拟规则 ${view.config.version}`, `Profile version ${view.profile.version} · Simulation rules ${view.config.version}`)}</p></details>
      </section>
      <section className="report-block"><h2>{t("你关注的方向", "Your priorities")}</h2><div className="report-goals"><span>{goals && profile.goals?.status === "known" ? fieldValue(goals, profile.goals.value, locale) : t("尚未明确", "Not specified")}</span></div></section>
      <section id="report-actions" className="report-block"><h2>{t("接下来可以做的事", "Your next steps")}</h2><ol className="report-steps">
        <li><span className="report-step-number">1</span><div><h3>{t("核对本次整理", "Review this overview")}</h3><p>{t("确认已记录的饮食、日常与目标；有变化可以直接修改。", "Review your recorded diet, routine and goals. Edit anything that has changed.")}</p></div></li>
        <li><span className="report-step-number">2</span><div><h3>{t("查看营养包与待核对项", "Review the pack and open details")}</h3><p>{plan?.summary[locale] || t("可以先生成初版整理，信息不足的商品会暂缓。", "Generate an initial overview; products without sufficient information remain on hold.")}</p></div></li>
        <li><span className="report-step-number">3</span><div><h3>{t("按需要继续完善", "Add details when ready")}</h3><p>{t("通过聊天或标准填写补充资料，再按最新画像更新方案。", "Add details in chat or the form, then update the plan from your latest profile.")}</p><button className="text-button" onClick={onChat}>{t("继续补充", "Continue")}</button></div></li>
      </ol></section>
      <section className="report-block"><h2>{t("已有补剂与待核对信息", "Current supplements and details to check")}</h2>
        {profileFields(["supplements_status", ...(profile.supplements_status?.value === "yes" ? ["supplement_products", "supplement_label", "supplement_use", "supplement_ingredients", "supplement_inventory_complete", "supplement_review_flags"] : [])])}
        <p className="report-note">{t("已有产品单独记录，不计入新增商品金额，也不会自动建议停用。", "Existing products are recorded separately, excluded from new-product costs and never automatically stopped.")}</p>
      </section>
      <section className="report-block"><h2>{t("逐项方案判断", "Candidate-by-candidate assessment")}</h2>
        {!plan && <p className="notice subtle">{t("当前画像还没有对应的新方案。你可以继续补充，或按当前信息生成报告与模拟营养包。旧方案保留在聊天历史中。", "No current plan matches this profile. Continue adding details or generate a report and simulated pack. Previous plans remain in chat history.")}</p>}
        {plan && <p>{plan.summary[locale]}</p>}
        {decisions.map(d => <article className="d2-insight" key={d.candidate_id}><h3>{d.candidate_id === "b12" ? "B12" : d.candidate_id === "omega3" ? "Omega-3" : d.candidate_id} · {d.status === "held" ? t("暂缓添加", "On hold") : d.status === "selected" ? t("已进入模拟组合", "In the simulated pack") : t("可参与选择", "Eligible for selection")}</h3><p>{d.message[locale]}</p>
          <details><summary>{t("查看依据与边界", "References and limitations")}</summary><p>{t("来源支持信息核对；是否准入为可配置的模拟规则，未经公司营养规则审核。", "Sources support information checks; eligibility follows configurable simulation rules, not approved company nutrition rules.")}</p>
            {d.source_ids.map(id => { const source = view.config.sources.find(s => s.id === id); return source && <p key={id}>{/^https?:/.test(source.url) ? <a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a> : source.title}</p>; })}</details>
        </article>)}
        {plan && <details><summary>{t("完整方案、依据与记录", "Full plan, basis and record")}</summary><PlanCard plan={plan} config={view.config} locale={locale} sessionId={view.id}/></details>}
      </section>
      {insights.length > 0 && <section className="report-block"><h2>{t("饮食与日常提示", "Food and routine notes")}</h2>{insights.map(i => <article key={i.rule_id} className="d2-insight"><p>{i.message[locale]}</p><details><summary>{t("参考来源", "References")}</summary>{i.source_ids.map(id => { const source = view.config.sources.find(s => s.id === id); return source && <p key={id}>{/^https?:/.test(source.url) ? <a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a> : source.title}</p>; })}</details></article>)}</section>}
      <section className="report-block"><h2>{t("继续完善这份报告", "Keep improving this report")}</h2>
        <button className="button secondary small" onClick={onChat}><MessageCircle size={16}/>{t("打开聊天，继续补充信息", "Open chat to add details")}</button>
        <div className="report-pair intake-future">
          <article><h3><Camera size={19}/>{t("标签照片识别 · 第三轮规划", "Label photo recognition · Planned for round 3")}</h3><p>{t("当前可在聊天中输入标签文字。照片识别尚未启用，不会上传照片。", "Type label text in chat for now. Photo recognition is not enabled; no photos are uploaded.")}</p><button disabled className="button ghost small">{t("拍照 / 上传标签 · 尚未开放", "Capture / upload label · Not available yet")}</button></article>
          <article><h3><Watch size={19}/>{t("Wearables · 即将上线", "Wearables · Coming soon")}</h3><p>{t("设备连接和数据导入尚未启用；不会读取健康数据。", "Device connections and imports are not enabled; no health data is read.")}</p><button disabled className="button ghost small">{t("连接设备 · 即将上线", "Connect device · Coming soon")}</button></article>
        </div>
        <p className="report-note">{t("语音输入与语音回复留在第二轮；本轮继续完善文字体验。", "Voice input and replies remain scheduled for round 2. This round completes the text experience.")}</p>
      </section>
    </div>
    <aside className={`pack-cart ${products.length || cartOpen ? "has-cart" : ""} ${cartOpen ? "open" : ""}`} id="intake-pack-cart" aria-label={t("你的每日营养包", "Your daily pack")}>
      <header className="pack-cart-head"><PackGlyph size={48}/><div className="pack-cart-heading"><h2>{t("你的每日营养包", "Your daily pack")}</h2><p>{t(`${kept.length} 件 · ${cart.state.days} 天`, `${kept.length} items · ${cart.state.days} days`)}</p></div><span className="pill neutral">{t("模拟数据", "Demo data")}</span><button className="pack-cart-close" onClick={onCloseCart} aria-label={t("关闭营养包", "Close pack")}><X size={18}/></button></header>
      {!products.length ? <section className="pack-cart-pending"><h3>{t("本次尚未加入商品", "No products added")}</h3><p>{plan?.summary[locale] || t("报告可以先查看，商品需要按当前信息生成。", "You can view the report before generating products from the current information.")}</p>{plan?.status === "ready" && !decisions.length && <p>{t("本次关注点尚未匹配到当前模拟规则中的商品。报告已完成，零商品不表示流程失败；可以继续补充饮食或其他目标。", "Your priorities did not match a product in the current simulation rules. The report is complete; an empty pack is not a failed assessment. Add diet information or other priorities anytime.")}</p>}{plan && <p>{money(0)}</p>}</section> : <>
        <ul className="pack-cart-items">{products.map(p => { const skipped = cart.state.skipped.includes(p.id); const ids = p.sku?.quantity_policy?.options.filter(o => o.units_per_day === p.daily_demo_units).flatMap(o => o.candidate_ids) || [];
          const reasons = ((plan?.insights || []) as unknown as Insight[]).filter(i => i.kind === "candidate" && view.config.rules.some(r => r.id === i.rule_id && r.candidate_id && ids.includes(r.candidate_id)));
          return <li key={p.id} data-skipped={skipped || undefined}><ProductArt form={p.sku?.form || "capsule"}/><div className="pack-cart-item"><div className="pack-cart-item-top"><strong>{p.name[locale]}</strong><span className="pack-cart-price">{money(cost(p))}</span></div><p className="pack-cart-dose">{t(`每天 ${p.daily_demo_units} 个演示单位 · 非实际剂量`, `${p.daily_demo_units} demo units/day · Not an actual dose`)}</p>{reasons.map(r => <p className="pack-cart-dose" key={r.rule_id}>{r.message[locale]}</p>)}<button className="pack-cart-toggle" aria-pressed={skipped} disabled={disabled} onClick={() => cart.toggle(p.id)}>{skipped ? t("重新加入", "Put back") : t("本次不选", "Skip this time")}</button></div></li>; })}</ul>
        <p className="pack-cart-note">{t("本次不选只影响购物车，不改变画像和方案依据。", "Skipping changes only this cart, not your profile or the plan's basis.")}</p>
        <fieldset className="pack-cart-cycle"><legend>{t("模拟周期", "Demo supply")}</legend><div>{CART_DAYS.map(days => <button key={days} disabled={disabled} aria-pressed={cart.state.days === days} onClick={() => cart.setDays(days)}>{t(`${days} 天`, `${days} days`)}</button>)}</div></fieldset>
        <dl className="pack-cart-totals"><div className="pack-cart-total"><dt>{t("模拟商品合计", "Demo product total")}</dt><dd>{money(total)}</dd></div></dl>
        <p className="pack-cart-note">{t("仅新增商品，不含已有补剂、税费和运费。预算按30天比较；切换周期不重新推荐。", "New products only; excludes existing supplements, tax and shipping. Budget comparisons use 30 days; changing supply does not rerun recommendations.")}</p>
        <button className="button primary full" disabled={disabled || !kept.length} onClick={() => setPreview(v => !v)}>{t("查看模拟清单", "Preview demo cart")}</button>
        {preview && <div className="notice subtle">{t(`清单：${kept.map(p => p.name.zh).join("、")}，合计 ${money(total)}。仅展示，不会下单或扣款。`, `Items: ${kept.map(p => p.name.en).join(", ")}. Total ${money(total)}. Preview only; no order or payment.`)}</div>}
      </>}
      <div className="pack-cart-more">{!plan && !view.pending_input && <button className="button secondary full" disabled={disabled} onClick={onGenerate}>{t("更新我的方案", "Update my plan")}</button>}<button className="text-button" disabled={disabled} onClick={() => onEdit("budget_amount")}>{t("修改预算", "Edit budget")}</button><button className="text-button" onClick={onChat}>{t("继续聊天补充", "Continue the conversation")}</button></div>
    </aside></div>
    <ReferenceLibrary library={demoData.referenceCatalog}/>
    {cartOpen && <div className="cart-backdrop" onClick={onCloseCart} aria-hidden="true"/>}
  </div>;
}
