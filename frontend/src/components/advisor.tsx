"use client";
import { useState } from "react";
import { Check, Leaf, MessageCircle, RefreshCw } from "lucide-react";
import type { Config, Constraints, Health, RecommendationRun, RunView, SessionView } from "@/lib/types";
import { assessmentScreen } from "@/lib/view";
import { fieldValue, money, observation } from "@/lib/display";
import { BudgetEditor, LifestyleInsights, PlanContents, PlanExclusions } from "./results";
import { frozenProductNames, PlanDownloads } from "./daily-plan";
import { DataNotice, Eyebrow, ProfileSummary } from "./shared";

// Only acknowledged interactions from this mounted page. Never rebuild speech from a profile.
export type AdvisorTurn = { id: string; prompt?: string; text: string; profileVersion: number; runId?: string };
export type Conversation = { sessionId: string; origin: "new" | "preset" | "restored"; turns: AdvisorTurn[] };

export function AdvisorHistory({ conversation, sessionId }: { conversation?: Conversation; sessionId: string }) {
  const active = conversation?.sessionId === sessionId ? conversation : undefined;
  return <div className="advisor-history" aria-label="本页对话记录">
    <div className="advisor-intro"><span className="advisor-avatar"><Leaf size={20}/></span><div><strong>ABL Wellness Advisor</strong><p>一起了解你的日常，确认信息后，再探索你的每日方案。</p></div></div>
    {!active || active.origin === "restored" ? <div className="recovery-note"><RefreshCw size={16}/><div><strong>已恢复上次评估进度</strong><p>已恢复资料、当前步骤与方案。此前的聊天文字暂不恢复；下方只展示本页已成功同步的交互。</p></div></div>
      : active.origin === "preset" ? <p className="recovery-note">已载入虚构演示资料，下面从当前进度继续。</p>
      : <p className="conversation-note">可以逐题选择，也可以切换为自由描述。每项资料都由你确认。</p>}
    {active?.turns.map(turn => <article className="advisor-turn" key={turn.id}>
      {turn.prompt && <p className="turn-prompt">{turn.prompt}</p>}
      <div className="turn-answer"><span className="turn-speaker">你的输入或操作</span><p>{turn.text}</p></div>
      <p className="turn-receipt"><Check size={12}/> 已同步 · 画像版本 {turn.profileVersion}{turn.runId ? " · 方案已记录" : ""}</p>
    </article>)}
  </div>;
}

const stateCopy: Record<string, [string, string]> = {
  question: ["正在了解你", "先确认必要信息，再生成模拟方案。"],
  confirmation: ["等待你的确认", "AI 整理的信息尚未全部确认。请在对话中核对来源与差异。"],
  fallback: ["换一种方式继续", "这段描述尚未写入画像。可以手动补充、重试或放弃。"],
  processing: ["正在整理描述", "请稍候，整理完成后仍需由你确认。"],
  ready: ["可以生成方案了", "必要信息已收集完成。请在对话中生成你的 Demo 方案。"],
  review: ["暂缓自动方案", "当前情况超出本 Demo 自动配置支持范围，需要专业人士进一步确认。"],
  incomplete: ["进度已保留", "还有信息需要确认，暂时不生成方案。"],
  refresh: ["正在同步", "请同步当前评估进度。"],
};

export function AdvisorSidebar({ session, config, run, prior, uncertain, disabled, onEdit }: {
  session: SessionView; config: Config; run?: RecommendationRun; prior?: RunView; uncertain: boolean; disabled: boolean; onEdit: () => void;
}) {
  const screen = assessmentScreen(session);
  // The backend pointer and current flag are selected by currentRun; readiness is also required.
  const current = !uncertain && screen === "ready" && run?.id === session.current_run_id ? run : undefined;
  const [title, description] = uncertain ? ["正在确认操作状态", "操作可能已提交，完成同步前暂不展示当前方案。"] : stateCopy[screen];
  return <aside className="advisor-sidebar" aria-label="个人方案侧栏" id="personal-plan">
    <a className="mobile-plan-link text-button" href="#advisor-dialog">返回对话 ↑</a>
    <header className="sidebar-heading"><span className="eyebrow">YOUR DAILY PACK</span><span className="pill neutral">DEMO</span></header>
    {current ? <><div className="sidebar-status"><h2>你的每日方案</h2><p>基于已确认资料 · 30 天模拟组合</p><span className="pill"><Check size={13}/> 与当前信息一致</span></div><PlanContents run={current} disabled={disabled}/></>
      : <><div className="sidebar-status"><span className="sidebar-symbol"><Leaf size={26}/></span><h2>{title}</h2><p>{description}</p></div>
        {prior && <div className="notice stale"><RefreshCw size={16}/><p>旧方案已失效。完成当前步骤后重新生成。</p></div>}
        {session.active_question && <div className="sidebar-next"><span className="small-label">正在确认</span><p>{session.active_question.text}</p></div>}
        {session.pending_proposal && <details className="sidebar-pending" open><summary>待核对资料与来源</summary><dl>{Object.entries(session.pending_proposal.update.fields).map(([id, value]) => {
          const field = config.fields.fields.find(f => f.id === id);
          return field ? <div key={id}><dt>{field.label}</dt><dd>{observation(field, value)}{session.pending_proposal?.conflicts?.[id] && <span className="pill amber">存在差异</span>}<blockquote>{session.pending_proposal?.quotes?.[id]}</blockquote></dd></div> : null;
        })}</dl></details>}
      </>}
    <details className="sidebar-profile" open={!current}><summary>本次个人资料</summary><ProfileSummary session={session} config={config}/><button className="text-button" disabled={disabled} onClick={onEdit}>修改我的信息</button></details>
    {prior && <details className="history-card"><summary>历史方案 · 仅作参考</summary><p>此方案已失效，不能作为当前配置。</p><p>{prior.run.selected_product_ids.map(id => frozenProductNames(prior.run)[id] || id).join("、") || "未选择模拟商品"} · {money(prior.run.total_monthly_cost_cents)} / 30 天</p><PlanDownloads run={prior.run} disabled={disabled}/></details>}
  </aside>;
}

export function AdvisorResult({ run, session, disabled, onOptimize, onEdit, onDescribe }: {
  run: RecommendationRun; session: SessionView; disabled: boolean; onOptimize: (constraints: Constraints) => void; onEdit: () => void; onDescribe: () => void;
}) {
  const [panel, setPanel] = useState<"why" | "budget" | "alternatives">();
  const reasons = [...new Set(run.daily_plan?.lines.flatMap(line => line.explanations) || Object.values(run.explanations || {}))];
  return <div className="advisor-result"><section className="surface result-message"><Eyebrow>方案已记录</Eyebrow><h1>你的方案准备好了。</h1><p className="lead">每日数量、模拟价格与成分明细已放在个人方案栏。我们可以继续在这里查看依据、调整预算或更新你的情况。</p><a className="mobile-plan-link text-button" href="#personal-plan">查看个人方案 ↓</a><LifestyleInsights run={run}/></section>
    <section className="advisor-actions" aria-label="方案快捷操作"><p className="small-label">接下来，你想了解什么？</p><div>
      <button disabled={disabled} aria-pressed={panel === "why"} onClick={() => setPanel("why")}>为什么推荐这些？</button>
      <button disabled={disabled} aria-pressed={panel === "budget"} onClick={() => setPanel("budget")}>调整预算</button>
      <button disabled={disabled} onClick={onEdit}>修改我的信息</button>
      <button disabled={disabled} aria-pressed={panel === "alternatives"} onClick={() => setPanel("alternatives")}>其他候选为什么未选</button>
    </div></section>
    {panel === "why" && <section className="surface explanation-panel"><h2>这份方案的依据</h2>{reasons.length ? reasons.map((reason, i) => <p key={i}>{reason}</p>) : <p>根据当前演示规则与组合限制，没有需要加入的新增模拟补充剂。</p>}<p className="fine-print">以上来自当前方案保存的演示规则解释，不是新的医学判断。</p></section>}
    {panel === "budget" && <BudgetEditor constraints={session.constraints} disabled={disabled} onOptimize={onOptimize}/>}
    {panel === "alternatives" && <PlanExclusions run={run} open/>}
    <button className="button secondary full" disabled={disabled} onClick={onDescribe}><MessageCircle size={17}/>用一句话更新我的情况</button><p className="fine-print">自由描述入口用于更新个人资料。预算调整请使用上方控件。</p>
  </div>;
}

export function AdvisorModeNotice({ health }: { health: Health }) {
  return <details className="advisor-mode-notice"><summary>{health.language_provider === "mock" ? "Mock 模式 · 自由描述仅支持预设示例" : "AI 数据提示 · 输入可能发送给外部服务"}</summary><DataNotice health={health}/></details>;
}

export function describeUpdates(updates: Record<string, unknown>, config: Config): string {
  return Object.entries(updates).map(([id, value]) => {
    const field = config.fields.fields.find(f => f.id === id);
    return field ? `${field.label}：${fieldValue(field, value)}` : id;
  }).join("；");
}
