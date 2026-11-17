import type { components } from "./api-schema";

export type IntakeView = components["schemas"]["IntakeView"];
export type IntakeField = components["schemas"]["IntakeField"];
export type IntakeConfig = components["schemas"]["IntakeConfig"];
export type IntakePlan = components["schemas"]["Plan"];
export type Locale = "zh" | "en";
export type Copy = { zh: string; en: string };
export type Example = { id: string; label: Copy; text: string };
export type ConfigResponse = { config: IntakeConfig; provider: string; model: string | null; examples: Example[] };
export type SavedAction = { path: string; method: string; body: Record<string, unknown> };

export function fieldLabel(field: IntakeField, locale: Locale) {
  return locale === "zh" ? field.label : field.label_en;
}

export function fieldUnit(field: IntakeField, locale: Locale) {
  if (!field.unit) return "";
  const parts = field.unit.split(" / ");
  return parts.length === 2 ? parts[locale === "zh" ? 0 : 1] : field.unit;
}

export function fieldValue(field: IntakeField, value: unknown, locale: Locale): string {
  const options = (locale === "zh" ? field.options : field.options_en) || {};
  if (Array.isArray(value)) return value.map(v => options[String(v)] || String(v)).join(locale === "zh" ? "、" : ", ");
  return options[String(value)] || (value === null || value === undefined ? "—" : String(value));
}

export function parseFieldInput(field: IntakeField, input: string): unknown {
  if (!input.trim()) throw new Error("empty");
  if (field.value_type === "number" || field.value_type === "integer") {
    const value = Number(input);
    if (!Number.isFinite(value) || (field.value_type === "integer" && !Number.isInteger(value)) ||
        (field.minimum != null && value < field.minimum) || (field.maximum != null && value > field.maximum)) throw new Error("range");
    return value;
  }
  if (field.value_type.endsWith("_list")) return [...new Set(input.split(/[\n;；]/).map(s => s.trim()).filter(Boolean))];
  return input;
}

export function visibleTurns(view: IntakeView) {
  // Retain failed/discarded messages too: a retry must not erase the conversation.
  return view.turns;
}
