import { ApiError } from "./api";
import type { components } from "./api-schema";
export type AnswerTurn = components["schemas"]["AdvisorTurn"];
export type AnswerEvent = { type: "start" | "done"; turn: AnswerTurn; replay?: boolean } | { type: "delta"; text: string };

// POST streaming keeps credentials on the server. Network chunks need not align with SSE frames.
export async function readAnswerStream(response: Response, onEvent: (event: AnswerEvent) => void) {
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(response.status, error?.detail?.code || "ANSWER_ERROR", error?.detail?.message || "暂时无法生成回答，请稍后重试。");
  }
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) throw new Error("回答连接未正确建立。");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let pending = "", done = false;
  try {
    while (true) {
      const chunk = await reader.read();
      pending += decoder.decode(chunk.value, { stream: !chunk.done });
      pending = pending.replace(/\r\n/g, "\n");
      let boundary: number;
      while ((boundary = pending.indexOf("\n\n")) >= 0) {
        const frame = pending.slice(0, boundary); pending = pending.slice(boundary + 2);
        const data = frame.split("\n").filter(line => line.startsWith("data: ")).map(line => line.slice(6)).join("\n");
        if (!data) continue;
        const event = JSON.parse(data) as AnswerEvent;
        if (event.type === "delta" && typeof event.text !== "string") throw new Error("回答格式不完整。");
        if (event.type === "done") done = true;
        onEvent(event);
        if (done) return;
      }
      if (chunk.done) break;
    }
    if (!done) throw new Error("回答连接已中断，尚未完成。可以重新生成回答。");
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
