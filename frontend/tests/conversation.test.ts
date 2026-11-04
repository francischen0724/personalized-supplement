import { beforeEach, expect, it, vi } from "vitest";
import { mergeAnswers, recordTurn, readConversation, saveConversation, type Conversation } from "@/lib/conversation";
import type { AnswerTurn } from "@/lib/answer-stream";

const conversation: Conversation = { sessionId: "one", origin: "new", turns: [{ id: "t", prompt: "你的年龄？", text: "26 岁", profileVersion: 1, kind: "message", reply: { id: "r", text: "实际返回的回复" } }] };
beforeEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

it("restores actual messages from this tab without mixing sessions", () => {
  saveConversation(conversation);
  expect(readConversation("one")).toEqual({ ...conversation, origin: "cached" });
  expect(readConversation("two")).toBeUndefined();
  sessionStorage.setItem("abl-conversation-v1-two", JSON.stringify(conversation));
  expect(readConversation("two")).toBeUndefined();
});

it("rejects malformed history and never synthesizes missing conversations", () => {
  sessionStorage.setItem("abl-conversation-v1-one", '{"sessionId":"one","turns":[{"text":{}}]}');
  expect(readConversation("one")).toBeUndefined();
  sessionStorage.setItem("abl-conversation-v1-one", 'broken-json');
  expect(readConversation("one")).toBeUndefined();
});

it("does not block assessment when storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("unavailable"); });
  expect(() => saveConversation(conversation)).not.toThrow();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("unavailable"); });
  expect(readConversation("one")).toBeUndefined();
});

it("merges durable replies without duplicating the question or keeping an interrupted retry", () => {
  const answer: AnswerTurn = { id: "a", request_id: "req", reply_id: "r", user_text: "26 岁", assistant_text: "部分", status: "interrupted", profile_version: 1, run_id: null, context_fingerprint: "f", created_at: "2026-11-04T00:00:00Z", expires_at: "2026-11-04T00:01:00Z" };
  const merged = mergeAnswers(conversation, [answer, { ...answer, id: "b", status: "completed", assistant_text: "完整真实回答" }]);
  expect(merged.turns).toHaveLength(1);
  expect(merged.turns[0].reply).toEqual({ id: "r", status: "completed", text: "完整真实回答" });
  const restored = mergeAnswers({ sessionId: "one", origin: "restored", turns: [] }, [answer]);
  expect(restored.turns[0].reply?.status).toBe("interrupted");
  expect(restored.turns[0].text).toBe(answer.user_text);
});


it("replaces only an exact retry of the failed call, preserving the original question", () => {
  const failed = { ...conversation, turns: [{ ...conversation.turns[0], failedCallId: "failed", reply: undefined }] };
  const retry = { ...conversation.turns[0], id: "new", prompt: "different", profileVersion: 2 };
  const merged = recordTurn(failed, retry, "failed");
  expect(merged.turns).toHaveLength(1);
  expect(merged.turns[0]).toEqual({ ...retry, id: "t", prompt: "你的年龄？" });
  expect(merged.turns[0].failedCallId).toBeUndefined();
  expect(recordTurn(failed, { ...retry, text: "我其实28岁了" }, "failed").turns).toHaveLength(2);
  expect(recordTurn(failed, retry, "different-call").turns).toHaveLength(2);
  saveConversation(failed);
  expect(readConversation("one")?.turns[0].failedCallId).toBe("failed");
});
