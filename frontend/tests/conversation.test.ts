import { beforeEach, expect, it, vi } from "vitest";
import { readConversation, saveConversation, type Conversation } from "@/lib/conversation";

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
