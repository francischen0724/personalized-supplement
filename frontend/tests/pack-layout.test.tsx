import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PackCart } from "@/components/pack-cart";
import { PackDetails, PackTuning } from "@/components/pack-tuning";
import { labelChange, snapshotPack, useCart } from "@/lib/cart";
import type { RecommendationRun, SessionView } from "@/lib/types";

const line = (sku_id: string, name: string, cents: number) => ({
  sku_id, name, form: "tablet", units_per_day: 1, total_units: 30, period_cost_cents: cents, label_serving_units: 1,
  explanations: [], ingredients: [], quantity_policy: { options: [] }, source: {},
});
const run = (id: string, lines: unknown[], exclusions: Record<string, string[]> = {}) =>
  ({ id, session_id: "s", exclusions, daily_plan: { days: 30, ingredient_totals: [], lines } }) as unknown as RecommendationRun;
const before = run("r1", [line("multi", "基础营养组合（模拟）", 10000), line("mock_magnesium", "镁（模拟）", 4900)]);
const after = run("r2", [line("multi", "基础营养组合（模拟）", 10000)], { mock_magnesium: ["OVERLAPS_EXISTING_SUPPLEMENT"] });
const session = {
  assessment: { session_id: "s", status: "READY_FOR_DEMO", next_action: { action: "GENERATE" },
    profile: { version: 2, fields: { existing_supplements: { status: "known", value: ["mock_magnesium"] } } } },
  constraints: { monthly_budget_cents: null, max_products: 4, max_daily_demo_units: null },
} as unknown as SessionView;

beforeEach(() => localStorage.clear());

describe("what a confirmed label changed in the pack", () => {
  it("lists items dropped for overlap with what the user takes, and the 30-day difference", () => {
    expect(labelChange(snapshotPack(before), after, ["mock_magnesium"])).toEqual({
      removed: [{ sku_id: "mock_magnesium", name: "镁（模拟）", monthly_cents: 4900 }], added: [], savingCents: 4900,
    });
  });

  it("names a replacement the new plan added and can report no saving", () => {
    const swapped = run("r2", [line("multi", "基础营养组合（模拟）", 10000), line("calm", "舒缓组合（模拟）", 6000)], { mock_magnesium: ["OVERLAPS_EXISTING_SUPPLEMENT"] });
    const change = labelChange(snapshotPack(before), swapped, []);
    expect(change?.added).toEqual(["舒缓组合（模拟）"]);
    expect(change?.savingCents).toBe(-1100);
  });

  it("shows nothing before a new plan, or when nothing was dropped for overlap", () => {
    expect(labelChange(snapshotPack(before), before, ["mock_magnesium"])).toBeUndefined();
    expect(labelChange(snapshotPack(before), run("r3", before.daily_plan!.lines), ["mock_magnesium"])).toBeUndefined();
    expect(labelChange(undefined, after, ["mock_magnesium"])).toBeUndefined();
  });
});

function Rail({ onLabelCta, onWearableCta }: { onLabelCta: () => void; onWearableCta: () => void }) {
  const cart = useCart(after.id);
  return <PackCart session={session} run={after} cart={cart} complete disabled={false} onCheckout={vi.fn()} onOptimize={vi.fn()}
    change={labelChange(snapshotPack(before), after, ["mock_magnesium"])} onLabelCta={onLabelCta} onWearableCta={onWearableCta}/>;
}

describe("the pinned pack summary", () => {
  it("shows what was removed and the saving, keeps the budget folded under checkout, and links to both cards", () => {
    const onLabelCta = vi.fn(), onWearableCta = vi.fn();
    const { container } = render(<Rail onLabelCta={onLabelCta} onWearableCta={onWearableCta}/>);
    expect(screen.getByText("你已在吃，已去掉")).toBeInTheDocument();
    expect(screen.getByText("比之前少 ¥49 / 30 天")).toBeInTheDocument();
    const budget = container.querySelector("details.pack-cart-budget")!;
    expect(budget).toHaveTextContent("按预算重新配置");
    expect(budget.hasAttribute("open")).toBe(false);
    expect(screen.queryByText("添加商品")).not.toBeInTheDocument();
    expect(screen.queryByText("已经在吃补剂了吗？")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "拍标签" }));
    fireEvent.click(screen.getByRole("button", { name: "接设备" }));
    expect(onLabelCta).toHaveBeenCalled();
    expect(onWearableCta).toHaveBeenCalled();
  });
});

function Tuning() {
  const cart = useCart(after.id);
  return <><PackTuning session={session} run={after} cart={cart} catalog={[]} disabled={false} onConfirmLabels={vi.fn()}/>
    <PackDetails session={session} run={after} cart={cart} catalog={[]} disabled={false}/></>;
}

describe("the tune-your-pack section", () => {
  it("holds only the label photo card; plan details sit apart and the budget stays in the cart", () => {
    render(<Tuning/>);
    const tuning = screen.getByRole("region", { name: "定制你的营养包" });
    expect(within(tuning).getByRole("heading", { name: "已经在吃补剂了吗？" })).toBeInTheDocument();
    expect(within(tuning).queryByText("成分、数量依据与导出")).not.toBeInTheDocument();
    const details = screen.getByRole("region", { name: "成分、数量依据与导出" });
    expect(within(details).getByText("成分、数量依据与导出")).toBeInTheDocument();
    expect(screen.queryByText("按预算重新配置")).not.toBeInTheDocument();
  });
});
