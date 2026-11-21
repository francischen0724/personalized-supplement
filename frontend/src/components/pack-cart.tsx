"use client";
import { ArrowRight, Camera, ChevronDown, Minus, Plus, ShieldCheck, SlidersHorizontal, Watch, X } from "lucide-react";
import type { Constraints, RecommendationRun, SessionView } from "@/lib/types";
import { CART_DAYS, MAX_QTY, cartSummary, type LabelChange, type useCart } from "@/lib/cart";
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
 * supply length are purchase choices made here. On the report it stays short enough
 * to sit pinned beside the page; tuning (labels, budget, adding, details) lives in the
 * main column (PackTuning).
 */
export type CatalogProduct = { id: string; name: string; form: string; active: boolean; suitable_diets: string[];
  price: { amount_cents: number; basis_units: number }; quantity_policy: { options: { units_per_day: number }[] };
  ingredients?: { ingredient_id: string }[] };

export function cartCatalog(run?: RecommendationRun): CatalogProduct[] {
  const products = run?.manifest?.config_snapshots.find(x => x.filename === "products.json")?.content.products;
  return Array.isArray(products) ? products as unknown as CatalogProduct[] : [];
}

/**
 * Why a product should not be added by hand: the same rule the plan uses. Something the
 * user already takes, or an ingredient already in their supplements or in the pack.
 */
export function addBlock(product: CatalogProduct, catalog: CatalogProduct[], taken: string[], inPack: string[], labels: { name: string; ingredient_ids?: string[] }[] = []): { reason: "taken" | "overlapTaken" | "overlapPack"; with: string } | undefined {
  const byId = new Map(catalog.map(p => [p.id, p]));
  const ingredients = (p?: CatalogProduct) => new Set((p?.ingredients ?? []).map(i => i.ingredient_id));
  const mine = ingredients(product);
  if (taken.includes(product.id)) return { reason: "taken", with: product.name };
  const clash = (ids: string[]) => ids.map(id => byId.get(id)).find(other => other && other.id !== product.id && [...ingredients(other)].some(i => mine.has(i)));
  const takenClash = clash(taken);
  if (takenClash) return { reason: "overlapTaken", with: takenClash.name };
  const label = labels.find(item => item.ingredient_ids?.some(id => mine.has(id)));
  if (label) return { reason: "overlapTaken", with: label.name };
  const packClash = clash(inPack);
  if (packClash) return { reason: "overlapPack", with: packClash.name };
  return undefined;
}

export function PackCart({ session, run, cart, complete, disabled, open = false, embedded = false, catalog, change, onLabelCta, onWearableCta, onClose, onGenerate, onQuestionnaire, onOptimize, onCheckout }: {
  session: SessionView; run?: RecommendationRun; cart: Cart; complete: boolean; disabled: boolean; open?: boolean;
  /** Demo catalog, used to check whether a skipped item can go back. */
  catalog?: CatalogProduct[];
  /** What the last confirmed label removed from the pack, and the difference it made. */
  change?: LabelChange;
  /** Jump to the label photo card in the main column. */
  onLabelCta?: () => void;
  /** Jump to the wearable card in the main column. */
  onWearableCta?: () => void;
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
  // The embedded cart has no live catalog: validate against the run's frozen catalog.
  const checkCatalog = catalog ?? cartCatalog(run);
  const takenValue = session.assessment.profile.fields?.existing_supplements?.value;
  const taken = Array.isArray(takenValue) ? takenValue as string[] : [];
  const inPack = summary.kept.map(x => x.line.sku_id);
  const restoreBlock = (id: string) => {
    const product = checkCatalog.find(p => p.id === id);
    return product ? addBlock(product, checkCatalog, taken, inPack, session.assessment.profile.fields?.existing_supplements?.labels) : undefined;
  };
  const blockText = (block: NonNullable<ReturnType<typeof addBlock>>) => s(block.reason === "taken" ? "addBlockedTaken" : block.reason === "overlapTaken" ? "addBlockedOverlapTaken" : "addBlockedOverlapPack", { name: block.with });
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
      <ul className="pack-cart-items">{summary.lines.map(({ line, skipped, costCents, qty, added }) => {
        const block = skipped ? restoreBlock(line.sku_id) : undefined;
        return <li key={line.sku_id} data-skipped={skipped || undefined}>
        <ProductArt form={line.form}/>
        <div className="pack-cart-item">
          <div className="pack-cart-item-top"><strong>{line.name}</strong><span className="pack-cart-price">{money(costCents)}</span></div>
          <p className="pack-cart-dose">{s("perDay", { u: line.units_per_day, unit: l => unitIn(l, line.form, line.units_per_day) })}</p>
          {line.explanations[0] && <p className="pack-cart-reason pack-cart-why">{line.explanations[0]}</p>}
          {added && <p className="pack-cart-reason">{s("addedByYou")}</p>}
          <div className="pack-cart-controls">
            {!skipped && <span className="pack-cart-qty" role="group" aria-label={t("quantity")}>
              <button type="button" aria-label={`${t("quantityLess")} ${line.name}`} disabled={disabled || qty <= 1} onClick={() => cart.setQty(line.sku_id, qty - 1)}><Minus size={13}/></button>
              <span>{qty}</span>
              <button type="button" aria-label={`${t("quantityMore")} ${line.name}`} disabled={disabled || qty >= MAX_QTY} onClick={() => cart.setQty(line.sku_id, qty + 1)}><Plus size={13}/></button>
            </span>}
            {added
              ? <button className="pack-cart-toggle" disabled={disabled} onClick={() => cart.removeAdded(line.sku_id)}>{s("removeItem")}</button>
              : <button className="pack-cart-toggle" aria-pressed={skipped} disabled={disabled || Boolean(block)} onClick={() => { if (!skipped || !restoreBlock(line.sku_id)) cart.toggle(line.sku_id); }}>{skipped ? s("putBack") : s("removeItem")}</button>}
          </div>
          {block && <p className="pack-cart-reason">{blockText(block)}</p>}
        </div>
      </li>; })}</ul>
      <p className="pack-cart-note">{s("skipNote")}</p>
      {change && <div className="pack-cart-removed" role="status">
        <ul>{change.removed.map(l => <li key={l.sku_id}><span>{l.name}<small>{s("labelRemoved")}</small></span><del>{money(l.monthly_cents)}</del></li>)}</ul>
        {change.added.length > 0 && <p className="pack-cart-note">{s("labelSwapped", { names: change.added.join("、") })}</p>}
      </div>}
      <fieldset className="pack-cart-cycle">
        <legend>{s("cycle")}</legend>
        <div>{CART_DAYS.map(days => <button key={days} aria-pressed={cart.state.days === days} disabled={disabled} onClick={() => cart.setDays(days)}>{s("days", { d: days })}</button>)}</div>
      </fieldset>
      <dl className="pack-cart-totals">
        <div><dt>{s("subtotal")}</dt><dd>{money(summary.totalCents)}</dd></div>
        <div><dt>{s("shipping")}</dt><dd className="muted">{s("shippingDemo")}</dd></div>
        <div className="pack-cart-total"><dt>{s("total")}</dt><dd>{money(summary.totalCents)}</dd></div>
      </dl>
      {change && change.savingCents > 0 && <p className="pack-cart-saving">{s("labelSaving", { price: money(change.savingCents) })}</p>}
      {summary.kept.length
        ? <button className="button primary full pack-cart-checkout" disabled={disabled || !onCheckout} onClick={onCheckout}>{s("checkout")}<ArrowRight size={16}/></button>
        : <p className="pack-cart-empty">{s("cartEmpty")}</p>}
    </>}

    {!embedded && run && onOptimize && <details className="pack-cart-budget">
      <summary><SlidersHorizontal size={16} aria-hidden="true"/><span>{s("budget")}</span><ChevronDown size={16} aria-hidden="true"/></summary>
      <BudgetEditor key={run.id} constraints={session.constraints} disabled={disabled} onOptimize={onOptimize} currentCents={hasCart ? summary.totalCents * 30 / summary.days : undefined}/>
    </details>}
    {!embedded && (onLabelCta || onWearableCta) && <div className="pack-cart-shortcuts">
      {onLabelCta && <button type="button" title={t("labelCtaHint")} onClick={onLabelCta}><Camera size={17} aria-hidden="true"/><span>{s("labelCta")}</span></button>}
      {onWearableCta && <button type="button" title={t("wearableCtaHint")} onClick={onWearableCta}><Watch size={17} aria-hidden="true"/><span>{s("wearableCta")}</span></button>}
    </div>}
    {embedded && run && <div className="pack-cart-more">
      {plan && summary.lines.length > 0 && <details><summary>{s("planDetails")}</summary><DailyPlanDetails run={run}/><PlanDownloads run={run} disabled={disabled}/></details>}
      <PlanExclusions run={run}/>
    </div>}
  </Root>;
}

/** Catalog products the user can add by hand, checked with the plan's overlap rule. */
export function AddProducts({ session, run, cart, catalog, disabled }: { session: SessionView; run?: RecommendationRun; cart: Cart; catalog: CatalogProduct[]; disabled: boolean }) {
  const { s } = useLocale();
  const summary = cartSummary(run, cart.state);
  if (!run?.daily_plan || !summary.lines.length) return null;
  const diet = session.assessment.profile.fields?.diet_type?.value as string | undefined;
  const inCart = new Set(summary.lines.map(l => l.line.sku_id));
  const more = catalog.filter(p => p.active && !inCart.has(p.id) && (!diet || p.suitable_diets.includes(diet)));
  if (!more.length) return null;
  const takenValue = session.assessment.profile.fields?.existing_supplements?.value;
  const taken = Array.isArray(takenValue) ? takenValue as string[] : [];
  const inPack = summary.kept.map(l => l.line.sku_id);
  return <details className="pack-cart-add"><summary>{s("addProducts")}</summary>
    <p className="pack-cart-note">{s("addProductsHint")}</p>
    <ul>{more.map(p => {
      const units = p.quantity_policy.options[0]?.units_per_day ?? 1;
      const monthly = Math.round(p.price.amount_cents * units * 30 / p.price.basis_units);
      const block = addBlock(p, catalog, taken, inPack, session.assessment.profile.fields?.existing_supplements?.labels);
      return <li key={p.id} className={block ? "blocked" : undefined}><span>{p.name}<small>{block ? s(block.reason === "taken" ? "addBlockedTaken" : block.reason === "overlapTaken" ? "addBlockedOverlapTaken" : "addBlockedOverlapPack", { name: block.with }) : `${money(monthly)} / 30`}</small></span>
        <button type="button" className="button secondary small" disabled={disabled || Boolean(block)} onClick={() => cart.add({ sku_id: p.id, name: p.name, form: p.form, units_per_day: units, monthly_cents: monthly })}><Plus size={14}/>{s("addToCart")}</button></li>;
    })}</ul>
  </details>;
}
