import { validInput } from "./display";
import type { ActiveQuestion, FieldSpec, FormValue } from "./types";

type ChatAnswer = { kind: "answer"; value: FormValue } | { kind: "invalid"; message: string } | { kind: "language" };

// Only explicit values for the current question take the deterministic path.
// Other sentences, ranges and multi-fact descriptions go through the validated language path.
export function chatAnswer(text: string, field: FieldSpec, question: ActiveQuestion, enteringNames = false): ChatAnswer {
  const raw = text.trim().normalize("NFKC");
  const answer = (value: FormValue): ChatAnswer => validInput({ ...field, options: question.options }, value)
    ? { kind: "answer", value } : { kind: "invalid", message: `请检查${field.label}的填写格式或范围。` };
  if (enteringNames && field.value_type === "string_list") return answer(raw.split(/[,，;；\n]/).map(s => s.trim()));
  if (field.value_type === "number" || field.value_type === "integer") {
    const unit = field.id === "age" ? "(?:周岁|岁)" : field.id === "sleep_hours" ? "(?:小时(?:\\s*/\\s*晚)?)" : "(?:次(?:\\s*/\\s*周)?)";
    const prefix = field.id === "age" ? "(?:(?:我(?:今年|现在|目前)?(?:是)?|今年)\\s*|I(?:'m| am)\\s+)?" : "";
    const match = raw.match(new RegExp(`^${prefix}([+-]?\\d+(?:\\.\\d+)?)\\s*(?:${unit})?[。.!！]?$`, "i"));
    if (match) {
      const result = answer(Number(match[1]));
      if (result.kind === "invalid") return { kind: "invalid", message: `请填写${field.label}${field.minimum == null ? "" : `（${field.minimum}–${field.maximum ?? "不限"}）`}${field.value_type === "integer" ? "，使用整数" : ""}。` };
      return result;
    }
  }
  if (field.value_type === "boolean" && ["是", "否"].includes(raw)) return answer(raw === "是");
  if ((field.value_type === "string_list" || field.value_type === "enum_list") && raw === "没有") return answer([]);
  const labels = Object.entries(question.options);
  if (field.value_type === "enum") {
    const choice = labels.find(([, label]) => label === raw);
    if (choice) return answer(choice[0]);
  }
  return { kind: "language" };
}

export function chatPlaceholder(field?: FieldSpec, enteringNames = false) {
  if (enteringNames && field) return `输入${field.label}的名称，多个名称用逗号分隔…`;
  if (field?.id === "age") return "输入你的年龄，例如 26…";
  if (field?.id === "sleep_hours") return "输入每晚睡眠小时数，例如 6.5…";
  if (field?.id === "exercise_sessions_per_week") return "输入每周运动次数，例如 3…";
  return field ? "输入你的回答，也可以补充更多情况…" : "说说你想了解或调整的地方…";
}
