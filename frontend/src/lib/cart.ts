"use client";
import { useEffect, useState } from "react";
import type { RecommendationRun } from "./types";

/**
 * Purchase choices for one recommendation run, kept in the browser only.
 * Skipping an item changes this order, never the recommendation itself;
 * a new run (new id) starts from a fresh cart.
 */
export type CartDays = 30 | 60 | 90;
export type CartState = { skipped: string[]; days: CartDays };
export const CART_DAYS: CartDays[] = [30, 60, 90];
const EMPTY: CartState = { skipped: [], days: 30 };

function storageKey(runId: string) { return `abl-cart-${runId}`; }

export function readCart(runId?: string): CartState {
  if (!runId) return EMPTY;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(runId)) || "null") as Partial<CartState> | null;
    if (!saved) return EMPTY;
    const days = CART_DAYS.includes(saved.days as CartDays) ? saved.days as CartDays : 30;
    const skipped = Array.isArray(saved.skipped) ? saved.skipped.filter((id): id is string => typeof id === "string") : [];
    return { skipped, days };
  } catch { return EMPTY; }
}

const CHANGE_EVENT = "abl-cart-change";

/** Every view of the same run's cart (bar count, sidebar, report, checkout) stays in sync. */
export function useCart(runId?: string) {
  const [state, setState] = useState<CartState>(EMPTY);
  useEffect(() => {
    setState(readCart(runId));
    const sync = (event: Event) => { if ((event as CustomEvent<string>).detail === runId) setState(readCart(runId)); };
    window.addEventListener(CHANGE_EVENT, sync);
    return () => window.removeEventListener(CHANGE_EVENT, sync);
  }, [runId]);
  function update(next: CartState) {
    setState(next);
    try { if (runId) localStorage.setItem(storageKey(runId), JSON.stringify(next)); } catch { /* Cart works without storage. */ }
    if (runId) window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: runId }));
  }
  return {
    state,
    toggle: (skuId: string) => update({ ...state, skipped: state.skipped.includes(skuId) ? state.skipped.filter(id => id !== skuId) : [...state.skipped, skuId] }),
    setDays: (days: CartDays) => update({ ...state, days }),
  };
}

export type CartLine = { line: NonNullable<RecommendationRun["daily_plan"]>["lines"][number]; skipped: boolean; costCents: number; totalUnits: number };

/** Scales the plan's 30-day lines to the chosen supply; prices stay demo data. */
export function cartSummary(run: RecommendationRun | undefined, state: CartState) {
  const plan = run?.daily_plan;
  const baseDays = plan?.days || 30;
  const lines: CartLine[] = (plan?.lines || []).map(line => ({
    line,
    skipped: state.skipped.includes(line.sku_id),
    costCents: Math.round(line.period_cost_cents * state.days / baseDays),
    totalUnits: Math.round(line.total_units * state.days / baseDays),
  }));
  const kept = lines.filter(l => !l.skipped);
  return { lines, kept, totalCents: kept.reduce((sum, l) => sum + l.costCents, 0), days: state.days };
}
