"use client";
import type { RecommendationRun, SessionView } from "@/lib/types";
import { cartSummary, type useCart } from "@/lib/cart";
import { useLocale } from "@/lib/i18n";
import { DailyPlanDetails, PlanDownloads } from "./daily-plan";
import { PlanExclusions } from "./results";
import { LabelScan } from "./label-scan";
import { AddProducts, type CatalogProduct } from "./pack-cart";

type Cart = ReturnType<typeof useCart>;

/**
 * The report's "tune your pack" section, right under the score: the label photo card
 * for what the user already takes. The pinned cart beside it shows the result.
 */
export function PackTuning({ session, run, cart, catalog, disabled, labelNote, onConfirmLabels }: {
  session: SessionView; run?: RecommendationRun; cart: Cart; catalog: CatalogProduct[]; disabled: boolean;
  labelNote?: string; onConfirmLabels?: (label: import("./label-scan").LabelIdentity) => void;
}) {
  const { s } = useLocale();
  const summary = cartSummary(run, cart.state);
  if (!onConfirmLabels) return null;
  return <section id="pack-tuning" className="report-block pack-tuning" aria-labelledby="pack-tuning-title">
    <h2 id="pack-tuning-title">{s("tuneTitle")}</h2>
    <p className="report-note">{s("tuneLead")}</p>
    {session.assessment.profile.fields?.existing_supplements?.labels?.map(label =>
      <p key={JSON.stringify(label)} className="report-note">{label.name} · {label.ingredients.join("、")}</p>)}
    <LabelScan sessionId={session.assessment.session_id} disabled={disabled} note={labelNote} catalog={catalog}
      packProductIds={summary.kept.map(l => l.line.sku_id)} onConfirm={onConfirmLabels}/>
  </section>;
}

/**
 * Pack details, folded, after the feature cards: adding products by hand, ingredients
 * and amounts with the plan export, and why other candidates were left out.
 */
export function PackDetails({ session, run, cart, catalog, disabled }: {
  session: SessionView; run?: RecommendationRun; cart: Cart; catalog: CatalogProduct[]; disabled: boolean;
}) {
  const { s, t } = useLocale();
  const summary = cartSummary(run, cart.state);
  if (!run) return null;
  const hasPack = Boolean(run.daily_plan && summary.lines.length);
  return <section className="pack-tuning-more pack-details" aria-label={t("planDetails")}>
    <AddProducts session={session} run={run} cart={cart} catalog={catalog} disabled={disabled}/>
    {hasPack && <details><summary>{s("planDetails")}</summary><DailyPlanDetails run={run}/><PlanDownloads run={run} disabled={disabled}/></details>}
    <PlanExclusions run={run}/>
  </section>;
}
