import React from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AddProducts, PackCart } from "@/components/pack-cart";
import { cartSummary, useCart } from "@/lib/cart";
import type { RecommendationRun, SessionView } from "@/lib/types";

const catalog = [
  { id: "multi", name: "复合维生素测试品", form: "tablet", active: true,
    suitable_diets: ["omnivore"], price: { amount_cents: 9000, basis_units: 60 },
    quantity_policy: { options: [{ units_per_day: 2 }] },
    ingredients: [{ ingredient_id: "b12" }] },
  { id: "b12", name: "B12测试品", form: "tablet", active: true,
    suitable_diets: ["omnivore"], price: { amount_cents: 4000, basis_units: 30 },
    quantity_policy: { options: [{ units_per_day: 1 }] },
    ingredients: [{ ingredient_id: "b12" }] },
];
const run = {
  id: "review-restore", session_id: "review", exclusions: {},
  manifest: { config_snapshots: [{ filename: "products.json", content: { products: catalog } }] },
  daily_plan: { days: 30, ingredient_totals: [], lines: [{
    sku_id: "multi", name: catalog[0].name, form: "tablet", units_per_day: 2,
    total_units: 60, period_cost_cents: 9000, label_serving_units: 2,
    explanations: [], ingredients: [], quantity_policy: { options: [] }, source: {},
  }] },
} as unknown as RecommendationRun;
const session = {
  assessment: { session_id: "review", status: "READY_FOR_DEMO",
    next_action: { action: "GENERATE" }, profile: { version: 1, fields: {
      diet_type: { status: "known", value: "omnivore" },
      existing_supplements: { status: "known", value: [] },
    } } }, constraints: { max_products: 4 },
} as unknown as SessionView;

function Cart({ embedded = false }: { embedded?: boolean }) {
  const cart = useCart(run.id);
  return <>
    <output data-testid="kept">{cartSummary(run, cart.state).kept.map(x => x.line.sku_id).join(",")}</output>
    <PackCart session={session} run={run} cart={cart} complete disabled={false}
      embedded={embedded} catalog={embedded ? undefined : catalog} onCheckout={vi.fn()}/>
    {!embedded && <AddProducts session={session} run={run} cart={cart} catalog={catalog} disabled={false}/>}
  </>;
}

beforeEach(() => localStorage.clear());

it("does not restore an overlapping product after removing it and adding its replacement", () => {
  render(<Cart/>);
  fireEvent.click(screen.getByText("添加商品"));
  expect(screen.getByRole("button", { name: "加入" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "移除" }));
  expect(screen.getByRole("button", { name: "加入" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "加入" }));
  expect(screen.getByRole("button", { name: "放回营养包" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "放回营养包" }));
  const kept = screen.getByTestId("kept").textContent?.split(",") ?? [];
  expect(kept.includes("multi") && kept.includes("b12")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "移除" }));
  expect(screen.getByRole("button", { name: "放回营养包" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "放回营养包" }));
  expect(screen.getByTestId("kept")).toHaveTextContent(/^multi$/);
});

it("uses the frozen catalog to guard restoration in the embedded cart", () => {
  const view = render(<Cart/>);
  fireEvent.click(screen.getByRole("button", { name: "移除" }));
  fireEvent.click(screen.getByText("添加商品"));
  fireEvent.click(screen.getByRole("button", { name: "加入" }));
  view.rerender(<Cart embedded/>);
  expect(screen.getByRole("button", { name: "放回营养包" })).toBeDisabled();
  expect(screen.getByTestId("kept")).toHaveTextContent(/^b12$/);
});
