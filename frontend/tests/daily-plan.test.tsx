import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DailyPlanDetails, frozenProductNames, PlanDownloads } from "@/components/daily-plan";
import type { RecommendationRun } from "@/lib/types";

const run = {
  id: "run-1", session_id: "session-1", selected_product_ids: ["sku-a"],
  manifest: { config_snapshots: [{ filename: "products.json", content: { products: [{ id: "sku-a", name: "当时的商品名称" }, { id: "sku-b", name: "当时的备选名称" }] } }] },
  daily_plan: { days: 30, lines: [{ sku_id: "sku-a", name: "已保存的方案名称", form: "tablet", units_per_day: 2, total_units: 60,
    period_cost_cents: 9000, label_serving_units: 2, explanations: ["本次模拟选择的理由"],
    ingredients: [{ ingredient_id: "x", name: "模拟成分 X", chemical_form: "fictional", amount_per_unit: "5.25", unit: "mg" }],
    quantity_policy: { options: [{ units_per_day: 2, rationale: "固定数量示例，未获专业审核" }] }, source: { note: "虚构标签" } }],
    ingredient_totals: [{ ingredient_id: "x", name: "模拟成分 X", chemical_form: "fictional", unit: "mg", amount_per_day: "10.5" }] },
} as unknown as RecommendationRun;

describe("frozen daily plan", () => {
  it("displays server quantities, totals and simulation boundaries", () => {
    render(<DailyPlanDetails run={run}/>);
    expect(screen.getByText("每日 2 片 · 30 天共 60 片")).toBeInTheDocument();
    expect(screen.getByText("10.5 mg / 天")).toBeInTheDocument();
    expect(screen.getByText(/不包含饮食或已有补剂/)).toBeInTheDocument();
    expect(screen.getByText("本次模拟选择的理由")).toBeInTheDocument();
    expect(frozenProductNames(run)).toEqual({ "sku-a": "已保存的方案名称", "sku-b": "当时的备选名称" });
  });
  it("does not invent daily quantities or offer exports for V0 history", () => {
    const old = { ...run, daily_plan: null };
    render(<><DailyPlanDetails run={old}/><PlanDownloads run={old}/></>);
    expect(screen.getByText(/旧版记录没有每日数量/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "下载方案表格" })).not.toBeInTheDocument();
    expect(frozenProductNames(old)["sku-a"]).toBe("当时的商品名称");
  });
  it("allows retry after export failure without affecting assessment state", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal("fetch", fetch);
    try {
      render(<PlanDownloads run={run}/>);
      fireEvent.click(screen.getByRole("button", { name: "下载方案表格" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("暂时无法导出");
      expect(screen.getByRole("button", { name: "下载方案表格" })).toBeEnabled();
      expect(fetch).toHaveBeenCalledWith("/backend/api/sessions/session-1/runs/run-1/plan?format=csv", { cache: "no-store" });
    } finally { vi.unstubAllGlobals(); }
  });
});
