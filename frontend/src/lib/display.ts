import type { FieldSpec, FormValue, ProfileValue } from "./types";
export const money = (cents: number) => new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
export function fieldValue(field: FieldSpec, value: unknown): string {
  if (value == null) return "尚未填写";
  if (Array.isArray(value)) return value.length ? value.map(v => field.options?.[String(v)] || String(v)).join("、") : "没有";
  if (typeof value === "boolean") return value ? "是" : "否";
  const unit: Record<string, string> = { age: " 岁", sleep_hours: " 小时 / 晚", exercise_sessions_per_week: " 次 / 周" };
  return field.options?.[String(value)] || `${value}${unit[field.id] || ""}`;
}
export function observation(field: FieldSpec, value?: ProfileValue) {
  if (!value || value.status === "unknown") return "尚待确认";
  if (value.status === "ambiguous") return "还需要进一步确认";
  if (value.status === "conflicted") return "表述存在差异，需要确认";
  if (value.labels?.length && Array.isArray(value.value)) {
    return fieldValue(field, [...value.value, ...value.labels.map(label => label.name)]);
  }
  return fieldValue(field, value.value);
}
// Input validity only. Readiness, acquisition, conflicts and product decisions stay on the server.
export function validInput(field: FieldSpec, value: FormValue): boolean {
  if (value === undefined || value === null) return false;
  if (field.value_type === "integer" || field.value_type === "number") return typeof value === "number" && Number.isFinite(value) && (field.value_type !== "integer" || Number.isInteger(value)) && (field.minimum == null || value >= field.minimum) && (field.maximum == null || value <= field.maximum);
  if (field.value_type === "boolean") return typeof value === "boolean";
  if (field.value_type === "enum") return typeof value === "string" && value in (field.options || {});
  return Array.isArray(value) && value.every(v => typeof v === "string" && v.trim().length > 0) && new Set(value).size === value.length && value.length >= (field.min_items || 0) && (field.max_items == null || value.length <= field.max_items) && (field.value_type !== "enum_list" || value.every(v => v in (field.options || {})));
}
export const exclusionCopy: Record<string, string> = {
  EXISTING_SUPPLEMENT_UNCONFIRMED_OR_UNKNOWN: "已有补剂信息尚未确认或不在当前模拟目录内",
  INACTIVE_PRODUCT: "该模拟商品暂未启用", NO_TRIGGERED_CANDIDATE: "当前信息未触发对应演示规则",
  DIET_NOT_COMPATIBLE_OR_UNCONFIRMED: "与已确认的饮食模式不匹配，或相关信息尚未确认",
  OVERLAPS_EXISTING_SUPPLEMENT: "与已记录的补剂存在模拟成分重叠",
  ALTERNATIVE_FOR_SELECTED_CANDIDATE: "已有同类候选商品入选", OVERLAPS_SELECTED_PRODUCT: "与已选商品存在模拟成分重叠",
  MONTHLY_BUDGET: "加入后会超出月度预算", DAILY_UNIT_LIMIT: "加入后会超出演示份数限制",
  PRODUCT_COUNT_LIMIT: "已达到商品数量限制", LOWER_OBJECTIVE_VALUE: "在当前限制下，包含此商品的最佳组合模拟评分较低",
  PRODUCT_EXCEEDS_MONTHLY_BUDGET: "即使只选这一件，也会超出月度预算",
  PRODUCT_EXCEEDS_DAILY_UNIT_LIMIT: "即使只选这一件，也会超出演示份数限制",
  NO_PRODUCTS_ALLOWED: "商品数量上限为 0，因此不加入新增模拟商品",
  HIGHER_COST_TIE_BREAK: "包含此商品的最佳组合评分相同，但当前组合价格更低",
  MORE_DAILY_UNITS_TIE_BREAK: "包含此商品的最佳组合评分和价格相同，但当前组合演示份数更少",
  MORE_PRODUCTS_TIE_BREAK: "包含此商品的最佳组合评分、价格和份数相同，但当前组合商品数量更少",
  PRODUCT_ID_TIE_BREAK: "组合评分、价格、份数和商品数量均相同，按固定商品编号顺序选择；不代表功效优劣",
};
export const insightTitles: Record<string, string> = {
  sleep_duration_note: "留意睡眠安排", sleep_quality_note: "关注睡醒后的感受", caffeine_note: "记录咖啡因饮用时间", activity_note: "保留你的运动习惯",
};
export const reviewCopy: Record<string, string> = {
  UNDER_18: "年龄不在当前成人演示范围内", PREGNANCY_OR_LACTATION: "你报告处于孕期或哺乳期",
  MEDICATION_REPORTED: "你报告正在使用药物", CONDITION_REPORTED: "你报告了已知健康状况",
  ALLERGY_REPORTED: "你报告了过敏情况", DIAGNOSED_DEFICIENCY_REPORTED: "你报告了已诊断的营养缺乏",
  UNRECOGNIZED_SUPPLEMENT: "已有补剂不在当前模拟目录中",
};
