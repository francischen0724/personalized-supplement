import { expect, it } from "vitest";
import { chatAnswer } from "@/lib/chat-answer";
import type { ActiveQuestion, FieldSpec } from "@/lib/types";

const field = { id: "age", label: "年龄", value_type: "integer", minimum: 0, maximum: 120 } as FieldSpec;
const question = { options: {} } as ActiveQuestion;

it.each(["26", "26 岁", "２６周岁", "我26岁", "我今年26岁。", "I am 26"])("takes explicit current-question numeric answer %s without a model", text => {
  expect(chatAnswer(text, field, question)).toEqual({ kind: "answer", value: 26 });
});
it.each(["25.5", "-1", "121"])("rejects invalid age %s instead of guessing", text => {
  expect(chatAnswer(text, field, question).kind).toBe("invalid");
});
it.each(["我26岁，每晚睡6小时", "26到30", "我不确定", "6小时"])("keeps complex, uncertain or mismatched text %s on the proposal path", text => {
  expect(chatAnswer(text, field, question)).toEqual({ kind: "language" });
});
it("accepts names only after explicit name-entry selection", () => {
  const names = { id: "medications", label: "药物", value_type: "string_list" } as FieldSpec;
  expect(chatAnswer("Demo Alpha, Demo Beta", names, question)).toEqual({ kind: "language" });
  expect(chatAnswer("Demo Alpha, Demo Beta", names, question, true)).toEqual({ kind: "answer", value: ["Demo Alpha", "Demo Beta"] });
  expect(chatAnswer("没有", names, question)).toEqual({ kind: "answer", value: [] });
});
