"use client";
import type { RecommendationRun, SessionView } from "@/lib/types";
import { cartSummary, type useCart } from "@/lib/cart";
import { useLocale } from "@/lib/i18n";
import { DailyPlanDetails, PlanDownloads } from "./daily-plan";
import { PlanExclusions } from "./results";
import { LabelScan } from "./label-scan";
import { AddProducts, type CatalogProduct } from "./pack-cart";

/**
 * The report's "tune your pack" section, in the main column right under the score:
 * label photos of what the user already takes, adding products, and the plan's
 * details. The pinned cart beside it shows the result and holds the budget.
 */
export function PackTuning({ session, run, cart, catalog, disabled, labelNote, onConfirmLabels }: {
  session: SessionView; run?: RecommendationRun; cart: ReturnType<typeof useCart>; catalog: CatalogProduct[]; disabled: boolean;
  labelNote?: string; onConfirmLabels?: (productIds: string[]) => void;
}) {
  const { s } = useLocale();
  const summary = cartSummary(run, cart.state);
  const plan = run?.daily_plan;
  const hasPack = Boolean(run && plan && summary.lines.length);
  if (!onConfirmLabels && !run) return null;
  return <section id="pack-tuning" className="report-block pack-tuning" aria-labelledby="pack-tuning-title">
    <h2 id="pack-tuning-title">{s("tuneTitle")}</h2>
    <p className="report-note">{s("tuneLead")}</p>
    {onConfirmLabels && <LabelScan sessionId={session.assessment.session_id} disabled={disabled} note={labelNote} catalog={catalog}
      packProductIds={summary.kept.map(l => l.line.sku_id)} onConfirm={onConfirmLabels}/>}
    {run && <div className="pack-tuning-more">
      <AddProducts session={session} run={run} cart={cart} catalog={catalog} disabled={disabled}/>
      {hasPack && <details><summary>{s("planDetails")}</summary><DailyPlanDetails run={run}/><PlanDownloads run={run} disabled={disabled}/></details>}
      <PlanExclusions run={run}/>
    </div>}
  </section>;
}
