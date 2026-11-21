import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AdvisorResponseCard } from "@/components/advisor";
import { applyCartProposal, readCart } from "@/lib/cart";
import type { RecommendationRun, SessionView } from "@/lib/types";

const line = (sku_id: string, name: string, cents: number) => ({
  sku_id, name, form: "tablet", units_per_day: 1, total_units: 30, period_cost_cents: cents, label_serving_units: 1,
  explanations: [], ingredients: [], quantity_policy: { options: [] }, source: {},
});
const run = { id: "run-cart", session_id: "s", exclusions: {}, daily_plan: { days: 30, ingredient_totals: [],
  lines: [line("multi", "基础营养组合（模拟）", 9000), line("mock_magnesium", "镁（模拟）", 6900)] } } as unknown as RecommendationRun;
const session = (proposed_cart: object) => ({
  assessment: { session_id: "s", status: "READY_FOR_DEMO", next_action: { action: "GENERATE" }, profile: { version: 3, fields: {} } },
  constraints: { monthly_budget_cents: null, max_products: 4, max_daily_demo_units: null }, current_run_id: run.id,
  advisor_reply: { id: "reply-1", kind: "cart", message: "我把购物车的修改整理好了，确认后才会生效。", context_fingerprint: "x", proposed_cart },
}) as unknown as SessionView;

beforeEach(() => localStorage.clear());

describe("cart changes asked for in chat", () => {
  it("merges removals, put-backs, quantities and supply into the cart choices", () => {
    const state = { skipped: ["multi"], days: 30 as const, qty: {}, added: [] };
    expect(applyCartProposal(state, { remove: ["mock_magnesium"], restore: ["multi"], quantity: { multi: 5 }, days: 60 }))
      .toEqual({ skipped: ["mock_magnesium"], days: 60, qty: { multi: 3 }, added: [] });
  });

  it("shows what changes and the new total, and applies only on confirm", () => {
    const onCartDone = vi.fn();
    render(<AdvisorResponseCard messageInHistory session={session({ remove: ["mock_magnesium"], names: { mock_magnesium: "镁（模拟）" } })}
      run={run} disabled={false} onConfirm={vi.fn()} onDismiss={vi.fn()} onCartDone={onCartDone}/>);
    expect(screen.getByText("移除 镁（模拟）")).toBeInTheDocument();
    expect(screen.getByText("¥69")).toBeInTheDocument();
    expect(screen.getByText("¥90")).toBeInTheDocument();
    expect(readCart(run.id).skipped).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));
    expect(readCart(run.id).skipped).toEqual(["mock_magnesium"]);
    expect(onCartDone).toHaveBeenCalledWith("reply-1", "确认购物车修改：移除 镁（模拟）。");
  });

  it("leaves the cart alone when the user keeps it", () => {
    const onCartDone = vi.fn();
    render(<AdvisorResponseCard messageInHistory session={session({ days: 90 })} run={run} disabled={false}
      onConfirm={vi.fn()} onDismiss={vi.fn()} onCartDone={onCartDone}/>);
    expect(screen.getByText("订购周期改为 90 天")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "先不改" }));
    expect(readCart(run.id).days).toBe(30);
    expect(onCartDone).toHaveBeenCalledWith("reply-1", "先不改购物车。");
  });
});

it("rechecks a restore at confirmation against a manually added replacement", () => {
  const product = (id: string) => ({ id, name: id, ingredients: [{ ingredient_id: "omega3" }] });
  const withCatalog = { ...run, manifest: { config_snapshots: [
    { filename: "products.json", content: { products: [product("multi"), product("algae")] } },
  ] } } as unknown as RecommendationRun;
  const state = { skipped: ["multi"], qty: {}, days: 30, added: [] };
  localStorage.setItem("abl-cart-" + run.id, JSON.stringify(state));
  const done = vi.fn();
  render(<AdvisorResponseCard session={session({ restore: ["multi"] })} run={withCatalog} disabled={false}
    onConfirm={vi.fn()} onDismiss={vi.fn()} onCartDone={done}/>);
  const replacement = { sku_id: "algae", name: "algae", form: "tablet", units_per_day: 1, monthly_cents: 100 };
  localStorage.setItem("abl-cart-" + run.id, JSON.stringify({ ...state, added: [replacement] }));
  fireEvent.click(screen.getByRole("button", { name: "确认修改" }));
  expect(screen.getByRole("alert")).toHaveTextContent("algae");
  expect(done).not.toHaveBeenCalled();
  const saved = readCart(run.id);
  expect(saved.skipped).toEqual(["multi"]);
  const swapped = applyCartProposal(saved, { remove: ["algae"], restore: ["multi"] });
  expect(swapped.added).toEqual([]);
  expect(swapped.skipped).toEqual([]);
});
