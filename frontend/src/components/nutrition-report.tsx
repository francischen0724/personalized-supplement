"use client";
import { WearablePortrait } from "./connectors";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronUp, Download, MessageCircle, X } from "lucide-react";
import type { Config, Constraints, RecommendationRun, SessionView } from "@/lib/types";
import { wellnessOf, type ReportItem, type Wellness } from "@/lib/wellness";
import { money } from "@/lib/display";
import { cartSummary, labelChange, useCart, type PackSnapshot } from "@/lib/cart";
import { useLocale } from "@/lib/i18n";
import { LifestyleInsights } from "./results";
import { PackCart } from "./pack-cart";
import { PackTuning } from "./pack-tuning";
import { SupplementArt } from "./art";
import { ProfileSummary } from "./shared";

const referenceNotes: Record<string, string> = {
  ashwagandha: "植物提取物。查看标签时，可以留意所用植物部位、提取规格与其他配料。",
  curcumin: "姜黄来源配方。不同产品的提取比例、复合成分和配方形式需要分别记录。",
  iron: "矿物质类型。标签中的化合物重量与元素铁含量需要区分。",
  algae: "藻来源油脂类型。资料应分别列出脂肪酸组成、每粒含量和来源。",
  gaba: "单一或复合成分类型。GABA 含量与其他共配成分需要分别列明。",
  vitamin_c: "维生素类型，有单方和复合配方。查看已有产品的标签时，也可以留意是否包含同一成分。",
  carnitine: "左旋肉碱类型。不同化学形式、每份规格与胶囊数量需要明确对应。",
  astaxanthin: "类胡萝卜素类型。原料来源、活性成分含量与配方辅料需分别标注。",
  flavonoid: "植物复合物类型。配方总量与其中各成分含量不能混为同一数值。",
  hyaluronic: "双成分配方参考。透明质酸与神经酰胺应各自记录含量和来源。",
  grapeseed: "植物提取物类型。提取物重量和标准化指标需要一并保留。",
  selenium: "微量元素类型。需要明确元素含量、单位与化学形式。",
  vitamin_d: "维生素类型。标签的单位、化学形式及是否与其他营养素共配都需要核对。",
  probiotic: "多菌株配方。比较标签时，可以留意菌株名称、数量的标注方式、保质期及其他配料。",
  biotin: "维生素与植物成分的复合配方参考。每种成分独立记录，不能仅按产品名称去重。",
  bacopa: "植物提取物类型。原料名称、植物部位与标准化含量需对应到真实标签。",
  fiber: "膳食成分类型。需要记录具体原料、每份含量与剂型。",
  glucosamine: "复合配方参考。氨糖形式、软骨素含量及原料来源需分别核对。",
  calcium: "多营养素配方参考。元素钙、维生素 D3 和 K2 需分别计量，避免重复计算。",
  lutein: "类胡萝卜素复合配方参考。叶黄素和其他共配成分各自保留含量与规格。",
};

function ReferenceDetail({ product, onClose }: { product: Wellness["reference_catalog"][number]; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => previous?.focus();
  }, []);
  return <div className="reference-overlay" onClick={onClose}><section role="dialog" aria-modal="true" aria-labelledby="reference-title" className="reference-dialog" onClick={e => e.stopPropagation()} onKeyDown={e => {
    if (e.key === "Escape") onClose();
    if (e.key === "Tab") { e.preventDefault(); close.current?.focus(); }
  }}><button ref={close} className="dialog-close" aria-label="关闭详情" onClick={onClose}><X size={22}/></button><span className="report-eyebrow">{product.category}</span><h2 id="reference-title">{product.name}</h2><p>{referenceNotes[product.id]}</p><div className="notice subtle">这是补剂类型介绍，未加入你的方案。此处不提供售价或服用数量。</div><h3>了解一款产品，可以先看什么？</h3><p>标签中的每份含量、成分来源、其他配料，以及与你已有产品是否重复。产品名称相似，不代表配方相同。</p><small>品类来自本次竞品研究。我们尚未核实这些类型对个人的适用性；介绍不代表功效或安全性承诺。</small></section></div>;
}

function ReportList({ title, items, empty }: { title: ReactNode; items: ReportItem[]; empty?: ReactNode }) {
  const { s } = useLocale();
  if (!items.length && !empty) return null;
  return <section className="report-block report-list"><h2>{title}</h2>
    {items.length ? items.map(item => <article key={item.title}><h3>{item.title}</h3><p>{item.text}</p><small>{s("basis", { s: item.source })}</small></article>) : <p className="report-empty">{empty}</p>}
  </section>;
}

const libraryArt = ["drop", "citrus", "leaf", "tablet", "softgel", "capsule", "scoop", "sachet"] as const;
const libraryColors = ["#CFDDE3", "#EAD9B8", "#C9D6C1", "#EBCFC4", "#F1E6A8", "#DCCFE0", "#BFD8D0", "#E6ECDC"];

/** Five-axis radar of the demo habit scores (0-100), drawn like a nutrition label. */
export function HabitRadar({ dimensions, label }: { dimensions: { id: string; label: string; score: number | null }[]; label: string }) {
  const size = 260, center = 130, radius = 92;
  const point = (index: number, value: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / dimensions.length;
    return [center + Math.cos(angle) * radius * value / 100, center + Math.sin(angle) * radius * value / 100];
  };
  const ring = (value: number) => dimensions.map((_, i) => point(i, value).join(",")).join(" ");
  const shape = dimensions.map((d, i) => point(i, d.score ?? 0).join(",")).join(" ");
  return <svg className="habit-radar" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
    {[20, 40, 60, 80, 100].map(v => <polygon key={v} points={ring(v)} className="habit-radar-ring"/>)}
    {dimensions.map((d, i) => { const [x, y] = point(i, 100); return <line key={d.id} x1={center} y1={center} x2={x} y2={y} className="habit-radar-axis"/>; })}
    <polygon points={shape} className="habit-radar-shape"/>
    {dimensions.map((d, i) => { const [x, y] = point(i, d.score ?? 0); return <circle key={d.id} cx={x} cy={y} r={3.5} className="habit-radar-dot"/>; })}
    {dimensions.map((d, i) => {
      const [x, y] = point(i, 122);
      return <text key={d.id} x={x} y={y} textAnchor={Math.abs(x - center) < 8 ? "middle" : x > center ? "start" : "end"} dominantBaseline="middle" className="habit-radar-label">
        <tspan>{d.label}</tspan><tspan x={x} dy="1.15em" className="habit-radar-value">{d.score ?? "—"}</tspan>
      </text>;
    })}
  </svg>;
}

export function NutritionReport({ session, config, run, disabled, onChat, onQuestionnaire, onEdit, onGenerate, onOptimize, onCheckout, onRefine, onConfirmLabels, labelNote, labelBefore, cartRequest = 0 }: { session: SessionView; config: Config; run?: RecommendationRun; disabled: boolean; onChat: () => void; onQuestionnaire: () => void; onEdit: () => void; onGenerate: () => void; onOptimize: (constraints: Constraints) => void; onCheckout?: () => void; onRefine?: (topic: string) => void; onConfirmLabels?: (productIds: string[]) => void; labelNote?: string; labelBefore?: PackSnapshot; cartRequest?: number }) {
  const { s, t } = useLocale();
  const survey = wellnessOf(session);
  const [detail, setDetail] = useState<string>();
  const [category, setCategory] = useState("全部");
  const [cartOpen, setCartOpen] = useState(false);
  const cart = useCart(run?.id);
  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setCartOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [cartOpen]);
  // The top bar pack button bumps cartRequest: open the sheet on phones, scroll to the column on wide screens.
  useEffect(() => {
    if (!cartRequest) return;
    if (window.matchMedia("(max-width: 900px)").matches && document.querySelector(".pack-cart.has-cart")) setCartOpen(true);
    else document.getElementById("personal-plan")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [cartRequest]);
  if (!survey) return <section className="surface"><h1>请重新连接以查看新版报告</h1></section>;
  const { report, reference_catalog: library } = survey;
  const product = library.find(p => p.id === detail);
  const summary = cartSummary(run, cart.state);
  const takenValue = session.assessment.profile.fields?.existing_supplements?.value;
  const change = labelChange(labelBefore, run, Array.isArray(takenValue) ? takenValue as string[] : []);
  const catalog = (config.catalog?.products ?? []) as never;
  function jumpTo(id: string) {
    setCartOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ session_id: session.assessment.session_id, report, answers: survey!.answers, questionnaire: survey!.questions, reference_catalog: library, recommendation: run ?? null }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `abl-report-v${report.profile_version}-r${report.survey_revision}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="nutrition-report">
    <header className="report-head">
      <h1>{s("reportTitle")}</h1>
      <p>{s("reportLead", { n: report.answered_count })}</p>
      <div className="report-head-actions"><button onClick={onChat} disabled={disabled} className="button secondary small"><MessageCircle size={16}/>{s("chatAdvisor")}</button><button className="button ghost small" onClick={download} disabled={disabled}><Download size={16}/>{s("saveReport")}</button></div>
    </header>
    <div className="report-layout"><div className="report-main">
      <section id="report-overview" className="report-label" aria-labelledby="report-rhythm">
        <h2 id="report-rhythm">{s("rhythmTitle")}</h2>
        <p className="report-label-note">{s("rhythmNote", { n: report.dimensions.length })}</p>
        <div className="label-score"><span>{s("scoreLabel")}{report.score_precision && <small className="label-score-precision">{s(report.score_precision === "refined" ? "scoreRefined" : "scoreBasic")}</small>}</span><span><strong>{report.score ?? "—"}</strong><small> / 100</small></span></div>
        {report.dimensions.length >= 5 && <div className="label-chart"><HabitRadar dimensions={report.dimensions} label={t("radarLabel")}/></div>}
        {report.dimensions.map(d => <div className="label-row" key={d.id}>
          <span className="label-row-name">{d.label}{d.precision && <em className={`label-precision ${d.precision}`}>{s(d.precision === "refined" ? "precisionRefined" : d.precision === "basic" ? "precisionBasic" : "precisionEstimated")}</em>}
            {onRefine && d.refine_topic && (d.refine_left ?? 0) > 0 && d.precision !== "refined" && <button type="button" className="text-button label-refine" disabled={disabled} onClick={() => onRefine(d.refine_topic!)}>{s("refineMore", { n: d.refine_left ?? 0 })}<ArrowRight size={13}/></button>}
          </span>
          <span className="label-bar">{d.score != null && <span style={{ width: `${d.score}%` }}/>}</span><strong>{d.score == null ? s("notFilled") : d.score}</strong></div>)}
        <div className="label-row label-row-strong"><span>BMI</span><span className="label-row-note">{report.bmi == null ? s("bmiMissing") : s("bmiNote")}</span><strong>{report.bmi ?? "—"}</strong></div>
        <p className="report-label-foot">{report.score_note}</p>
        <details className="report-method"><summary>{s("howScored")}</summary><ul>{report.dimensions.map(d => <li key={d.id}>{d.label}：{d.basis}</li>)}</ul><p>{s("scoreMethod")}</p><small>{report.version} · 画像 v{report.profile_version} · 问卷 r{report.survey_revision}</small></details>
        {report.score == null && <button className="text-button" disabled={disabled} onClick={onQuestionnaire}>{s("fillMore")}<ArrowRight size={15}/></button>}
      </section>

      <PackTuning session={session} run={run} cart={cart} catalog={catalog} disabled={disabled} labelNote={labelNote} onConfirmLabels={onConfirmLabels}/>

      {survey.intake && <WearablePortrait sessionId={session.assessment.session_id} answers={survey.answers} disabled={disabled}/>}

      <section className="report-block" aria-labelledby="report-goals">
        <h2 id="report-goals">{s("goalsTitle")}</h2>
        <div className="report-goals">{report.goals.length ? report.goals.map(g => <span key={g} className={g === report.primary_goal ? "primary-goal" : ""}>{g}{g === report.primary_goal && <small>{s("primary")}</small>}</span>) : <p>{s("noGoals")}</p>}</div>
        <p className="report-note">{s("goalsNote")}</p>
        {Boolean(report.goal_observations?.length) && <details className="report-method"><summary>{s("goalAnswers", { n: report.goal_observations.length })}</summary><dl className="goal-observations">{report.goal_observations.map(o => <div key={o.title}><dt>{o.title}</dt><dd>{o.text}</dd></div>)}</dl></details>}
      </section>

      {report.daily_tasks.length > 0 && <section id="report-actions" className="report-block" aria-labelledby="report-tasks">
        <h2 id="report-tasks">{s("tasksTitle")}</h2>
        <ol className="report-steps">{report.daily_tasks.map((item, i) => <li key={item.title}><span className="report-step-number" aria-hidden="true">{i + 1}</span><div><h3>{item.title}</h3><p>{item.text}</p><small>{s("basis", { s: item.source })}</small></div></li>)}</ol>
      </section>}

      <div className="report-pair"><ReportList title={s("concernsTitle")} items={report.concerns} empty={s("concernsEmpty")}/><ReportList title={s("remindersTitle")} items={report.reminders} empty={s("remindersEmpty")}/></div>
      <div className="report-pair"><ReportList title={s("dietTitle")} items={report.diet_tips}/><ReportList title={s("routineTitle")} items={report.routine_tips}/></div>
      {run && <LifestyleInsights run={run}/>}
      <details className="report-profile"><summary>{s("profileDetails")}</summary><ProfileSummary session={session} config={config}/><button className="text-button" disabled={disabled} onClick={onEdit}>{s("editProfile")}</button></details>
    </div>
    <PackCart catalog={catalog} change={change} onLabelCta={onConfirmLabels ? () => jumpTo("label-scan") : undefined} onWearableCta={survey.intake ? () => jumpTo("wearable-portrait") : undefined} onOptimize={onOptimize} session={session} run={run} cart={cart} complete={survey.complete} disabled={disabled} open={cartOpen} onClose={() => setCartOpen(false)} onGenerate={onGenerate} onQuestionnaire={onQuestionnaire} onCheckout={onCheckout}/>
    </div>
    {run?.daily_plan && summary.lines.length > 0 && <button className="cart-bar" onClick={() => setCartOpen(true)}><span>{s("cartBar", { n: summary.kept.length, price: money(summary.totalCents), d: summary.days })}</span><span>{s("viewPack")}<ChevronUp size={16}/></span></button>}
    {cartOpen && <div className="cart-backdrop" aria-hidden="true" onClick={() => setCartOpen(false)}/>}

    <section id="reference-library" className="reference-library" aria-labelledby="reference-title">
      <div className="reference-head"><h2 id="reference-title">{s("libraryTitle")}</h2><span>{s("libraryCount", { n: library.length })}</span></div>
      <p>{s("libraryLead")}</p>
      <div className="catalog-filters" role="group" aria-label="补剂类型筛选">{["全部", ...new Set(library.map(p => p.category))].map(c => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c === "全部" ? s("libraryAll") : c}</button>)}</div>
      <div className="reference-grid">{library.filter(p => category === "全部" || p.category === category).map((p, i) => <button className="reference-product" key={p.id} onClick={() => setDetail(p.id)}><span className="reference-art" style={{ background: libraryColors[i % libraryColors.length] }}><SupplementArt kind={libraryArt[i % libraryArt.length]}/></span><span className="reference-category">{p.category}</span><strong>{p.name}</strong><span className="reference-status">{s("referenceOnly")}<ArrowRight size={14}/></span></button>)}</div>
    </section>
    {product && <ReferenceDetail product={product} onClose={() => setDetail(undefined)}/>}
    <p className="report-endnote">{s("reportEndnote")}</p>
  </div>;
}
