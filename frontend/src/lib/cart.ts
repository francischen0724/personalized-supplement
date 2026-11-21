"use client";
import { useEffect, useState } from "react";
import type { RecommendationRun } from "./types";

/**
 * Purchase choices for one recommendation run, kept in the browser only.
 * Skipping an item changes this order, never the recommendation itself;
 * a new run (new id) starts from a fresh cart.
 */
export type CartDays = 30 | 60 | 90;
/** A catalog product the user put in the cart themselves (a snapshot, demo prices). */
export type AddedItem = { sku_id: string; name: string; form: string; units_per_day: number; monthly_cents: number };
export type CartState = { skipped: string[]; days: CartDays; qty: Record<string, number>; added: AddedItem[] };
export const CART_DAYS: CartDays[] = [30, 60, 90];
export const MAX_QTY = 3;
const EMPTY: CartState = { skipped: [], days: 30, qty: {}, added: [] };

function storageKey(runId: string) { return `abl-cart-${runId}`; }

export function readCart(runId?: string): CartState {
  if (!runId) return EMPTY;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(runId)) || "null") as Partial<CartState> | null;
    if (!saved) return EMPTY;
    const days = CART_DAYS.includes(saved.days as CartDays) ? saved.days as CartDays : 30;
    const skipped = Array.isArray(saved.skipped) ? saved.skipped.filter((id): id is string => typeof id === "string") : [];
    const qty: Record<string, number> = {};
    for (const [id, n] of Object.entries(saved.qty || {})) if (Number.isInteger(n) && n >= 1 && n <= MAX_QTY) qty[id] = n;
    const added = Array.isArray(saved.added) ? saved.added.filter((item): item is AddedItem =>
      Boolean(item) && typeof item.sku_id === "string" && typeof item.name === "string" && typeof item.form === "string"
      && Number.isInteger(item.units_per_day) && Number.isInteger(item.monthly_cents)) : [];
    return { skipped, days, qty, added };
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
    setQty: (skuId: string, n: number) => update({ ...state, qty: { ...state.qty, [skuId]: Math.min(MAX_QTY, Math.max(1, n)) } }),
    add: (item: AddedItem) => update({ ...state, added: state.added.some(a => a.sku_id === item.sku_id) ? state.added : [...state.added, item] }),
    removeAdded: (skuId: string) => update({ ...state, added: state.added.filter(a => a.sku_id !== skuId) }),
    /** Apply several choices at once (a cart change confirmed in chat). */
    replace: (next: CartState) => update(next),
  };
}

type PlanLine = NonNullable<RecommendationRun["daily_plan"]>["lines"][number];
export type CartLine = { line: PlanLine; skipped: boolean; costCents: number; totalUnits: number; qty: number; added: boolean };

/** Scales the plan's 30-day lines to the chosen supply; prices stay demo data. */
export function cartSummary(run: RecommendationRun | undefined, state: CartState) {
  const plan = run?.daily_plan;
  const baseDays = plan?.days || 30;
  const qty = (id: string) => state.qty[id] ?? 1;
  const lines: CartLine[] = (plan?.lines || []).map(line => ({
    line,
    skipped: state.skipped.includes(line.sku_id),
    costCents: Math.round(line.period_cost_cents * state.days / baseDays) * qty(line.sku_id),
    totalUnits: Math.round(line.total_units * state.days / baseDays) * qty(line.sku_id),
    qty: qty(line.sku_id),
    added: false,
  }));
  // Items the user added themselves; the recommendation run itself never changes.
  for (const item of plan ? state.added : []) {
    if (lines.some(l => l.line.sku_id === item.sku_id)) continue;
    const line = { sku_id: item.sku_id, name: item.name, form: item.form, units_per_day: item.units_per_day,
      period_cost_cents: item.monthly_cents, total_units: item.units_per_day * 30, explanations: [] } as unknown as PlanLine;
    lines.push({ line, skipped: false, costCents: Math.round(item.monthly_cents * state.days / 30) * qty(item.sku_id),
      totalUnits: item.units_per_day * state.days * qty(item.sku_id), qty: qty(item.sku_id), added: true });
  }
  const kept = lines.filter(l => !l.skipped);
  return { lines, kept, totalCents: kept.reduce((sum, l) => sum + l.costCents, 0), days: state.days };
}

/** The recommended pack before a label confirmation, to show what it changed. */
export type PackSnapshot = { runId: string; lines: { sku_id: string; name: string; monthly_cents: number }[] };
export function snapshotPack(run?: RecommendationRun): PackSnapshot | undefined {
  const plan = run?.daily_plan;
  if (!run || !plan) return undefined;
  const days = plan.days || 30;
  return { runId: run.id, lines: plan.lines.map(l => ({ sku_id: l.sku_id, name: l.name, monthly_cents: Math.round(l.period_cost_cents * 30 / days) })) };
}

/**
 * What a confirmed label changed in the recommended pack: items dropped because the user
 * already takes them (or an overlapping supplement), items the new plan added instead,
 * and the 30-day difference. Undefined until a new run replaces the snapshot's run.
 */
export function labelChange(before: PackSnapshot | undefined, run: RecommendationRun | undefined, taken: string[]) {
  const plan = run?.daily_plan;
  if (!before || !run || !plan || run.id === before.runId) return undefined;
  const now = new Set(plan.lines.map(l => l.sku_id));
  const was = new Set(before.lines.map(l => l.sku_id));
  const removed = before.lines.filter(l => !now.has(l.sku_id)
    && (taken.includes(l.sku_id) || (run.exclusions?.[l.sku_id] ?? []).includes("OVERLAPS_EXISTING_SUPPLEMENT")));
  if (!removed.length) return undefined;
  const days = plan.days || 30;
  const after = plan.lines.reduce((sum, l) => sum + Math.round(l.period_cost_cents * 30 / days), 0);
  const prior = before.lines.reduce((sum, l) => sum + l.monthly_cents, 0);
  return { removed, added: plan.lines.filter(l => !was.has(l.sku_id)).map(l => l.name), savingCents: prior - after };
}
export type LabelChange = NonNullable<ReturnType<typeof labelChange>>;

/** Cart changes the Advisor proposed in chat; applied only when the user confirms. */
export type CartProposal = { remove?: string[]; restore?: string[]; quantity?: Record<string, number>; days?: CartDays | null; names?: Record<string, string> };
export function applyCartProposal(state: CartState, proposal: CartProposal): CartState {
  const remove = proposal.remove ?? [], restore = proposal.restore ?? [];
  const skipped = [...new Set([...state.skipped.filter(id => !restore.includes(id)), ...remove])];
  const qty = { ...state.qty };
  for (const [id, n] of Object.entries(proposal.quantity ?? {})) qty[id] = Math.min(MAX_QTY, Math.max(1, n));
  for (const item of state.added) if (remove.includes(item.sku_id)) delete qty[item.sku_id];
  const added = state.added.filter(item => !remove.includes(item.sku_id));
  return { ...state, added, skipped: skipped.filter(id => !state.added.some(item => item.sku_id === id)), qty, days: proposal.days && CART_DAYS.includes(proposal.days) ? proposal.days : state.days };
}
