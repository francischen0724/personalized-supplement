import { describe, expect, it } from "vitest";
import { addBlock } from "@/components/pack-cart";

const product = (id: string, name: string, ingredients: string[]) => ({
  id, name, form: "tablet", active: true, suitable_diets: ["omnivore"],
  price: { amount_cents: 5000, basis_units: 30 }, quantity_policy: { options: [{ units_per_day: 1 }] },
  ingredients: ingredients.map(ingredient_id => ({ ingredient_id })),
});
const multi = product("mock_multi_standard", "复合维生素（模拟）", ["vitamin_c", "b12"]);
const b12 = product("mock_b12", "B12（模拟）", ["b12"]);
const magnesium = product("mock_magnesium", "镁（模拟）", ["magnesium"]);
const calm = product("mock_calm_blend", "舒缓组合（模拟）", ["magnesium", "gaba"]);
const catalog = [multi, b12, magnesium, calm];

describe("adding products by hand follows the plan's overlap rule", () => {
  it("does not offer a supplement the user already takes", () => {
    expect(addBlock(multi, catalog, ["mock_multi_standard"], [])).toEqual({ reason: "taken", with: multi.name });
  });

  it("flags an ingredient the user already takes", () => {
    expect(addBlock(b12, catalog, ["mock_multi_standard"], [])).toEqual({ reason: "overlapTaken", with: multi.name });
  });

  it("flags an ingredient already in the pack", () => {
    expect(addBlock(calm, catalog, [], ["mock_magnesium"])).toEqual({ reason: "overlapPack", with: magnesium.name });
  });

  it("allows a product with nothing in common", () => {
    expect(addBlock(magnesium, catalog, ["mock_multi_standard"], ["mock_b12"])).toBeUndefined();
  });
});
