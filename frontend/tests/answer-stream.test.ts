import { describe, expect, it } from "vitest";
import { readAnswerStream } from "../src/lib/answer-stream";

describe("answer stream", () => {
  it("decodes split Chinese bytes and frames incrementally", async () => {
    const bytes = new TextEncoder().encode('data: {"type":"delta","text":"你好"}\n\ndata: {"type":"done","turn":{"status":"completed"}}\n\n');
    let sent = 0;
    const stream = new ReadableStream({ pull(controller) { if (sent === bytes.length) controller.close(); else controller.enqueue(bytes.slice(sent, ++sent)); } });
    const events: unknown[] = [];
    await readAnswerStream(new Response(stream, { headers: { "Content-Type": "text/event-stream" } }), e => events.push(e));
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ type: "delta", text: "你好" });
  });
  it("keeps a truncated network stream incomplete", async () => {
    const events: unknown[] = [];
    await expect(readAnswerStream(new Response('data: {"type":"delta","text":"半截"}\n\n', { headers: { "Content-Type": "text/event-stream" } }), e => events.push(e))).rejects.toThrow("中断");
    expect(events).toEqual([{ type: "delta", text: "半截" }]);
  });
  it("rejects an error response before displaying text", async () => {
    await expect(readAnswerStream(new Response('{"detail":{"code":"ANSWER_IN_PROGRESS","message":"等待"}}', { status: 409 }), () => {})).rejects.toThrow("等待");
  });
});
