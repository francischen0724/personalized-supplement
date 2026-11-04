"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, Leaf, MessageCircle, ShieldCheck, ShoppingBag, Target, X } from "lucide-react";
import type { Config, Constraints, RecommendationRun, SessionView } from "@/lib/types";
import { wellnessOf, type ReportItem, type Wellness } from "@/lib/wellness";
import { assessmentScreen } from "@/lib/view";
import { reviewCopy } from "@/lib/display";
import { BudgetEditor, LifestyleInsights, PlanContents, PlanExclusions } from "./results";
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
  }}><button ref={close} className="dialog-close" aria-label="关闭详情" onClick={onClose}><X size={22}/></button><span className="report-eyebrow">REFERENCE / {product.category}</span><h2 id="reference-title">{product.name}</h2><p>{referenceNotes[product.id]}</p><div className="notice subtle">这是补剂类型介绍，未加入你的方案。此处不提供售价或服用数量。</div><h3>了解一款产品，可以先看什么？</h3><p>标签中的每份含量、成分来源、其他配料，以及与你已有产品是否重复。产品名称相似，不代表配方相同。</p><small>品类来自本次竞品研究。我们尚未核实这些类型对个人的适用性；介绍不代表功效或安全性承诺。</small></section></div>;
}

function ReportSection({ title, eyebrow, items, empty }: { title: string; eyebrow: string; items: ReportItem[]; empty?: string }) {
  return <section className="report-card"><span className="report-eyebrow">{eyebrow}</span><h2>{title}</h2>{items.length ? <div className="report-items">{items.map((item, i) => <article key={item.title}><span className="report-item-number">{String(i + 1).padStart(2, "0")}</span><div><h3>{item.title}</h3><p>{item.text}</p><small>依据：{item.source}</small></div></article>)}</div> : <p className="report-empty">{empty}</p>}</section>;
}

function ScoreChart({ report }: { report: Wellness["report"] }) {
  const point = (i: number, radius: number) => [150 + Math.sin(i * Math.PI / 2) * radius, 150 - Math.cos(i * Math.PI / 2) * radius].join(",");
  const complete = report.dimensions.every(d => d.score != null);
  return <div className="score-chart"><svg viewBox="0 0 300 300" role="img" aria-label={complete ? "四维生活习惯演示分雷达图" : "四维资料未齐，雷达图暂不填充"}>
    {[25, 50, 75, 100].map(r => <polygon key={r} points={[0, 1, 2, 3].map(i => point(i, r)).join(" ")} fill="none" stroke="#d8dfd3"/>)}
    {[0, 1, 2, 3].map(i => <line key={i} x1={150} y1={150} x2={point(i, 100).split(",")[0]} y2={point(i, 100).split(",")[1]} stroke="#d8dfd3"/>)}
    {complete && <polygon points={report.dimensions.map((d, i) => point(i, d.score!)).join(" ")} fill="#e7ed99" fillOpacity="0.7" stroke="#7a8954" strokeWidth={2}/>}
    <text x={150} y={143} textAnchor="middle" className="chart-caption">生活习惯演示分</text><text x={150} y={177} textAnchor="middle" className="chart-score">{report.score ?? "—"}</text>
    <text x={150} y={28} textAnchor="middle">饮食</text><text x={275} y={155} textAnchor="middle">作息</text><text x={150} y={285} textAnchor="middle">运动</text><text x={25} y={155} textAnchor="middle">情绪</text>
  </svg></div>;
}

export function NutritionReport({ session, config, run, disabled, onChat, onQuestionnaire, onEdit, onGenerate, onOptimize }: { session: SessionView; config: Config; run?: RecommendationRun; disabled: boolean; onChat: () => void; onQuestionnaire: () => void; onEdit: () => void; onGenerate: () => void; onOptimize: (constraints: Constraints) => void }) {
  const survey = wellnessOf(session);
  const [detail, setDetail] = useState<string>();
  const [category, setCategory] = useState("全部");
  if (!survey) return <section className="surface"><h1>请重新连接以查看新版报告</h1></section>;
  const { report, reference_catalog: library } = survey;
  const review = assessmentScreen(session) === "review";
  const product = library.find(p => p.id === detail);
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ session_id: session.assessment.session_id, report, answers: survey!.answers, questionnaire: survey!.questions, reference_catalog: library, recommendation: run ?? null }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `abl-report-v${report.profile_version}-r${report.survey_revision}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="nutrition-report">
    <header className="report-hero"><div><span className="report-eyebrow">YOUR EVERYDAY, IN FOCUS</span><h1>你的个人营养报告<span>从今天的小改变开始。</span></h1><p>基于本次已记录的回答，回顾你的目标、日常习惯与模拟营养方案。</p><div className="report-hero-actions"><button onClick={onChat} disabled={disabled} className="button primary"><MessageCircle size={17}/>与 Advisor 聊聊</button><button className="button secondary" onClick={download} disabled={disabled}><Download size={17}/>保存本次报告</button></div></div><div className="report-emblem"><Leaf size={58} strokeWidth={1}/><span>ABL<br/>DAILY WELLNESS</span></div></header>
    <nav className="report-nav" aria-label="报告章节"><a href="#report-overview">我的概览</a><a href="#report-actions">每日小目标</a><a href="#personal-plan">营养方案</a><a href="#reference-library">补剂类型</a></nav>
    <div className="report-columns"><div className="report-main">
      <section id="report-overview" className="report-card report-overview"><span className="report-eyebrow">01 / YOUR SNAPSHOT</span><h2>看看你的生活节奏</h2><div className="report-score-grid"><ScoreChart report={report}/><div className="dimension-list">{report.dimensions.map(d => <div key={d.id}><div><span>{d.label}</span><strong>{d.score == null ? "尚未填写" : `${d.score} / 100`}</strong></div><div className="dimension-track">{d.score != null && <span style={{ width: `${d.score}%` }}/>}</div></div>)}</div></div><p className="score-disclosure">{report.score_note}</p><details className="report-method"><summary>这些分数如何计算？</summary><ul>{report.dimensions.map(d => <li key={d.id}>{d.label}：{d.basis}</li>)}</ul><p>使用 ABL 自定义演示映射，与 Lemonbox 的内部算法无关。分数不参与补剂选择；不包含体质评分、缺乏诊断或疾病概率。</p><small>{report.version} · 画像 v{report.profile_version} · 问卷 r{report.survey_revision}</small></details>
      {report.score == null && <button className="text-button" disabled={disabled} onClick={onQuestionnaire}>补充问卷信息<ArrowRight size={15}/></button>}
      <div className="bmi-strip"><div><span>BMI 指数</span><strong>{report.bmi ?? "—"}</strong></div><p>{report.bmi == null ? "尚未记录身高或体重，暂不计算。" : "按体重（kg）÷ 身高（m）的平方计算，仅呈现数值，不作个人健康判断。"}</p></div></section>
      <section className="report-card goal-summary"><span className="report-eyebrow">02 / YOUR PRIORITIES</span><h2>本次改善目标</h2><div className="report-goals">{report.goals.length ? report.goals.map(g => <span key={g} className={g === report.primary_goal ? "primary-goal" : ""}><Target size={16}/>{g}{g === report.primary_goal && <small>首要</small>}</span>) : <p>尚未选择目标。</p>}</div><p className="muted">目标用来组织这份报告，不表示需要为每个目标添加补剂。</p>{Boolean(report.goal_observations?.length) && <details className="report-method"><summary>回顾目标相关的回答（{report.goal_observations.length}）</summary><dl className="goal-observations">{report.goal_observations.map(o => <div key={o.title}><dt>{o.title}</dt><dd>{o.text}</dd></div>)}</dl></details>}</section>
      <div id="report-actions"><ReportSection eyebrow="03 / SMALL STEPS" title="每日小目标" items={report.daily_tasks}/></div>
      <ReportSection eyebrow="04 / PAY ATTENTION" title="值得留意的健康线索" items={report.concerns} empty="当前回答未触发额外提示；这不代表已排除健康问题。"/>
      <ReportSection eyebrow="05 / PERSONAL NOTES" title="特殊提醒" items={report.reminders} empty="当前已记录的信息没有触发额外提醒。实际用药或补剂变化时，请更新资料。"/>
      <ReportSection eyebrow="06 / AT THE TABLE" title="饮食建议" items={report.diet_tips}/>
      <ReportSection eyebrow="07 / YOUR RHYTHM" title="运动与作息" items={report.routine_tips}/>
      {run && <LifestyleInsights run={run}/>}
      <details className="report-card report-profile"><summary>查看本次个人资料</summary><ProfileSummary session={session} config={config}/><button className="text-button" disabled={disabled} onClick={onEdit}>修改资料</button></details>
    </div><aside className="report-pack" id="personal-plan"><div className="report-pack-heading"><ShoppingBag size={22}/><div><span className="report-eyebrow">YOUR DAILY PACK</span><h2>你的每日营养方案</h2></div><span className="pill neutral">DEMO</span></div>
      {run ? <><PlanContents run={run} disabled={disabled}/><PlanExclusions run={run}/><BudgetEditor key={run.id} constraints={session.constraints} disabled={disabled} onOptimize={onOptimize}/></> : <section className="report-card"><ShieldCheck size={30}/><h3>{review ? "暂缓自动配置" : "方案尚未生成"}</h3><p>{review ? "当前情况超出本 Demo 自动配置支持范围。报告仍可查看；实际补充方案需要专业人士确认。" : "补齐必要资料并完成范围检查后，再生成模拟组合。"}</p>{review && <ul>{(session.assessment.review_reason_codes || []).map(code => <li key={code}>{reviewCopy[code] || code}</li>)}</ul>}{assessmentScreen(session) === "ready" && (survey.complete ? <button className="button primary" disabled={disabled} onClick={onGenerate}>生成模拟组合<ArrowRight size={16}/></button> : <button className="button primary" disabled={disabled} onClick={onQuestionnaire}>继续完成评估<ArrowRight size={16}/></button>)}</section>}
      <div className="report-pack-note"><Leaf size={23}/><h3>从你的日常出发。</h3><p>这里展示本次模拟组合。你可以查看每项的选择依据，或调整预算后重新配置。</p></div>
    </aside></div>
    <section id="reference-library" className="reference-library"><span className="report-eyebrow">EXPLORE / INGREDIENT TYPES</span><h2>认识不同的补剂类型<span>{library.length} 种参考类型</span></h2><p>以下是研究中记录的品类展示，不是为你推荐的购物清单。真实商品、价格、用量和适用规则待公司资料审核后接入。</p><div className="catalog-filters" role="group" aria-label="补剂类型筛选">{["全部", ...new Set(library.map(p => p.category))].map(c => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</div>
      <div className="reference-grid">{library.filter(p => category === "全部" || p.category === category).map((p, i) => <button className="reference-product" key={p.id} onClick={() => setDetail(p.id)}><div className={`reference-art art-${i % 5}`} aria-hidden="true"><span className="capsule-shape"/><small>ABL · REFERENCE</small></div><span className="reference-category">{p.category}</span><strong>{p.name}</strong><span className="reference-status">参考资料 · 未加入方案<ArrowRight size={15}/></span></button>)}</div>
    </section>
    {product && <ReferenceDetail product={product} onClose={() => setDetail(undefined)}/>}
    <p className="report-endnote">本报告用于产品体验演示。商品与配置规则为模拟资料，生活习惯分未经临床验证；不构成诊断、治疗或实际服用建议。</p>
  </div>;
}
