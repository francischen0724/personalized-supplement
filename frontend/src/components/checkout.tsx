"use client";
import { ArrowLeft } from "lucide-react";
import type { RecommendationRun } from "@/lib/types";
import { cartSummary, useCart } from "@/lib/cart";
import { money } from "@/lib/display";
import { unitIn, useLocale } from "@/lib/i18n";

/** Demo checkout: an order summary only. No address, payment or order is created. */
export function Checkout({ run, onBack, onDone }: { run?: RecommendationRun; onBack: () => void; onDone: () => void }) {
  const { s, unit } = useLocale();
  const cart = useCart(run?.id);
  const summary = cartSummary(run, cart.state);
  return <div className="checkout">
    <h1>{s("checkoutTitle")}</h1>
    <p className="checkout-lead">{s("checkoutLead")}</p>
    <section className="checkout-label" aria-labelledby="checkout-pack">
      <div className="checkout-label-head"><h2 id="checkout-pack">{s("packTitle")}</h2><span>{s("days", { d: summary.days })}</span></div>
      {summary.kept.length ? summary.kept.map(({ line, costCents, totalUnits }) => <div className="checkout-row" key={line.sku_id}>
        <span>{line.name}<small>{s("checkoutUnits", { u: line.units_per_day, unit: l => unitIn(l, line.form, line.units_per_day), t: totalUnits })}</small></span>
        <strong>{money(costCents)}</strong>
      </div>) : <p className="checkout-row">{s("checkoutNothing")}</p>}
      <div className="checkout-row checkout-muted"><span>{s("shipping")}</span><span>{s("shippingDemo")}</span></div>
      <div className="checkout-total"><span>{s("total")}</span><strong>{money(summary.totalCents)}</strong></div>
    </section>
    <section className="checkout-next">
      <h2>{s("realNextTitle")}</h2>
      <p>{s("realNext")}</p>
    </section>
    <div className="checkout-actions">
      <button className="button primary" onClick={onDone}>{s("finishDemo")}</button>
      <button className="button secondary" onClick={onBack}><ArrowLeft size={16}/>{s("backToPack")}</button>
    </div>
  </div>;
}
