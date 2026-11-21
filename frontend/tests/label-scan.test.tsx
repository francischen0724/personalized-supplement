import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { LabelScan, type LabelScanResult } from "@/components/label-scan";

const result: LabelScanResult = {
  provider: "openai", model: "test", best_product_id: "mock_magnesium",
  matches: [["mock_magnesium"], ["mock_b_complex"], ["mock_zinc_elderberry"]],
  extraction: {
    readable: true, product_name: "甘氨酸镁复合片（示例标签）", brand: "示例品牌", form: "tablet",
    serving: { amount: "2", unit: "片" }, servings_per_container: "60", suggested_use: "每日1次，每次2片", notes: null,
    ingredients: [
      { name: "镁（甘氨酸镁）", amount: "200", unit: "mg", daily_value_percent: "67", confidence: "clear" },
      { name: "维生素B6", amount: "1.4", unit: "mg", daily_value_percent: "100", confidence: "clear" },
      { name: "锌", amount: null, unit: null, daily_value_percent: null, confidence: "check" },
    ],
  },
};
const catalog = [{ id: "mock_magnesium", name: "镁（模拟）" }, { id: "mock_b_complex", name: "B 族组合（模拟）" }];

function stubFetch(scan: Partial<Response> & { json?: () => Promise<unknown> }) {
  const calls: [string, RequestInit | undefined][] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init]);
    if (url.startsWith("/labels/")) return { blob: () => Promise.resolve(new Blob(["png"], { type: "image/png" })) };
    return { ok: true, json: () => Promise.resolve(result), ...scan };
  }));
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("label photo → supplement facts", () => {
  it("reads a sample label and shows the facts with clear and check marks and pack overlaps", async () => {
    const calls = stubFetch({});
    const onConfirm = vi.fn();
    render(<LabelScan sessionId="s1" disabled={false} catalog={catalog} packProductIds={["mock_magnesium"]} onConfirm={onConfirm}/>);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "甘氨酸镁（示例）" })); });
    expect(calls[0][0]).toBe("/labels/sample-magnesium.png");
    const [url, init] = calls[1];
    expect(url).toBe("/backend/api/sessions/s1/label-scan");
    expect((init!.headers as Record<string, string>)["X-Label-Sample"]).toBe("magnesium");
    expect(await screen.findByText("甘氨酸镁复合片（示例标签）")).toBeInTheDocument();
    expect(screen.getByText(/片剂 · 每份 2 片 · 每瓶 60 份/)).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getByText("200 mg")).toBeInTheDocument();
    expect(within(rows[0]).getByText("67%")).toBeInTheDocument();
    expect(within(rows[0]).getByText("和营养包里的「镁（模拟）」成分重复")).toBeInTheDocument();
    expect(within(rows[2]).getByText("看不太清，请核对")).toBeInTheDocument();
    expect(within(rows[2]).getByLabelText("请核对")).toBeInTheDocument();
    expect(screen.getByText("数值来自标签识别，只做展示，不做推荐或计算。")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /确认，记为我在吃的/ }));
    expect(onConfirm).toHaveBeenCalledWith({ name: result.extraction.product_name, ingredients: result.extraction.ingredients.map(i => i.name) });
  });

  it("lets the user correct a number that was hard to read", async () => {
    stubFetch({});
    render(<LabelScan sessionId="s1" disabled={false} onConfirm={vi.fn()}/>);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "甘氨酸镁（示例）" })); });
    fireEvent.click(await screen.findByRole("button", { name: /修改数值/ }));
    fireEvent.change(screen.getByLabelText("锌每份含量"), { target: { value: "8 mg" } });
    fireEvent.click(screen.getByRole("button", { name: /改好了/ }));
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[2]).getByText("8 mg")).toBeInTheDocument();
    expect(within(rows[2]).queryByText("看不太清，请核对")).not.toBeInTheDocument();
  });

  it("explains a failed read and offers a retake", async () => {
    stubFetch({ ok: false, json: () => Promise.resolve({ detail: { message: "这张照片暂时没读出来，可以换个角度重拍。" } }) });
    render(<LabelScan sessionId="s1" disabled={false} onConfirm={vi.fn()}/>);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "鱼油（示例）" })); });
    expect(await screen.findByRole("alert")).toHaveTextContent("换个角度重拍");
    fireEvent.click(screen.getByRole("button", { name: /重新拍/ }));
    expect(screen.getByRole("button", { name: "复合维生素（示例）" })).toBeInTheDocument();
  });

  it("offers camera and photo library pickers", () => {
    const { container } = render(<LabelScan sessionId="s1" disabled={false} onConfirm={vi.fn()}/>);
    const inputs = container.querySelectorAll("input[type=file]");
    expect(inputs).toHaveLength(2);
    expect(inputs[0].getAttribute("capture")).toBe("environment");
    expect(screen.getByText(/照片只用来读取，不保存/)).toBeInTheDocument();
  });
});
