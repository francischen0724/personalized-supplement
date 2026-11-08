"use client";
import { ArrowRight, ShieldCheck, X } from "lucide-react";
import type { Constraints, RecommendationRun, SessionView } from "@/lib/types";
import { CART_DAYS, cartSummary, type useCart } from "@/lib/cart";
import { money, reviewCopy } from "@/lib/display";
import { unitIn, useLocale } from "@/lib/i18n";
import { assessmentScreen } from "@/lib/view";
import { PackGlyph, ProductArt } from "./art";
import { DailyPlanDetails, PlanDownloads } from "./daily-plan";
import { BudgetEditor, PlanExclusions } from "./results";

type Cart = ReturnType<typeof useCart>;

/**
 * The report's right column: the recommended daily pack as a cart. Products,
 * daily amounts and prices come from the run; only "skip this time" and the
 * supply length are purchase choices made here.
 */
export function PackCart({ session, run, cart, complete, disabled, open = false, embedded = false, onClose, onGenerate, onQuestionnaire, onOptimize, onCheckout }: {
  session: SessionView; run?: RecommendationRun; cart: Cart; complete: boolean; disabled: boolean; open?: boolean;
  /** Inside the chat sidebar: no sheet behaviour, no budget editor (the chat has its own). */
  embedded?: boolean;
  onClose?: () => void; onGenerate?: () => void; onQuestionnaire?: () => void; onOptimize?: (constraints: Constraints) => void; onCheckout?: () => void;
}) {
  const { t, s, unit } = useLocale();
  const review = assessmentScreen(session) === "review";
  const summary = cartSummary(run, cart.state);
  const plan = run?.daily_plan;
  const hasCart = Boolean(run && plan && summary.lines.length);
  const Root = embedded ? "section" : "aside";
  const titleId = embedded ? "pack-cart-title-chat" : "pack-cart-title";
  return <Root className={embedded ? "pack-cart embedded" : `pack-cart ${hasCart ? "has-cart" : ""} ${open ? "open" : ""}`} id={embedded ? undefined : "personal-plan"} aria-labelledby={titleId}>
    <header className="pack-cart-head">
      <PackGlyph size={48}/>
      <div className="pack-cart-heading">
        <h2 id={titleId}>{s("packTitle")}</h2>
        {run && plan && <p>{s("cartCount", { n: summary.kept.length, d: summary.days })}</p>}
      </div>
      <span className="pill neutral">{s("demoData")}</span>
      {!embedded && <button className="pack-cart-close" aria-label={t("closePack")} onClick={onClose}><X size={18}/></button>}
    </header>

    {!run ? <section className="pack-cart-pending">
      <ShieldCheck size={26} aria-hidden="true"/>
      <h3>{review ? s("reviewHold") : s("noPackYet")}</h3>
      <p>{review ? s("reviewText") : s("noPackText")}</p>
      {review && <ul>{(session.assessment.review_reason_codes || []).map(code => <li key={code}>{reviewCopy[code] || code}</li>)}</ul>}
      {assessmentScreen(session) === "ready" && onGenerate && onQuestionnaire && (complete
        ? <button className="button primary full" disabled={disabled} onClick={onGenerate}>{s("generate")}<ArrowRight size={16}/></button>
        : <button className="button primary full" disabled={disabled} onClick={onQuestionnaire}>{s("continueAssessment")}<ArrowRight size={16}/></button>)}
    </section> : !plan ? <section className="pack-cart-pending"><DailyPlanDetails run={run}/><p className="pack-cart-legacy-total">{money(run.total_monthly_cost_cents)} / 30</p></section>
    : !summary.lines.length ? <section className="pack-cart-pending">
      <h3>{s("emptyPlanTitle")}</h3><p>{s("emptyPlanText")}</p>
      <PlanDownloads run={run} disabled={disabled}/>
    </section> : <>
      <ul className="pack-cart-items">{summary.lines.map(({ line, skipped, costCents }) => <li key={line.sku_id} data-skipped={skipped || undefined}>
        <ProductArt form={line.form}/>
        <div className="pack-cart-item">
          <div className="pack-cart-item-top"><strong>{line.name}</strong><span className="pack-cart-price">{money(costCents)}</span></div>
          <p className="pack-cart-dose">{s("perDay", { u: line.units_per_day, unit: l => unitIn(l, line.form, line.units_per_day) })}</p>
          {line.explanations[0] && <p className="pack-cart-reason">{line.explanations[0]}</p>}
          <button className="pack-cart-toggle" aria-pressed={skipped} disabled={disabled} onClick={() => cart.toggle(line.sku_id)}>{skipped ? s("putBack") : s("skip")}</button>
        </div>
      </li>)}</ul>
      <p className="pack-cart-note">{s("skipNote")}</p>
      <fieldset className="pack-cart-cycle">
        <legend>{s("cycle")}</legend>
        <div>{CART_DAYS.map(days => <button key={days} aria-pressed={cart.state.days === days} disabled={disabled} onClick={() => cart.setDays(days)}>{s("days", { d: days })}</button>)}</div>
      </fieldset>
      <dl className="pack-cart-totals">
        <div><dt>{s("subtotal")}</dt><dd>{money(summary.totalCents)}</dd></div>
        <div><dt>{s("shipping")}</dt><dd className="muted">{s("shippingDemo")}</dd></div>
        <div className="pack-cart-total"><dt>{s("total")}</dt><dd>{money(summary.totalCents)}</dd></div>
      </dl>
      {summary.kept.length
        ? <button className="button primary full pack-cart-checkout" disabled={disabled || !onCheckout} onClick={onCheckout}>{s("checkout")}<ArrowRight size={16}/></button>
        : <p className="pack-cart-empty">{s("cartEmpty")}</p>}
    </>}

    {run && <div className="pack-cart-more">
      {plan && summary.lines.length > 0 && <details><summary>{s("planDetails")}</summary><DailyPlanDetails run={run}/><PlanDownloads run={run} disabled={disabled}/></details>}
      <PlanExclusions run={run}/>
      {!embedded && onOptimize && <details><summary>{s("budget")}</summary><BudgetEditor key={run.id} constraints={session.constraints} disabled={disabled} onOptimize={onOptimize}/></details>}
    </div>}
  </Root>;
}
