// Presentation history only. Never use browser messages as confirmed profile data.
import type { AnswerTurn } from "./answer-stream";
export type AdvisorTurn = { id: string; failedCallId?: string; prompt?: string; questionId?: string; resumePrompt?: boolean; text: string; profileVersion: number; runId?: string; kind?: "message" | "action"; sourceReplyId?: string; reply?: { id: string; text: string; status?: AnswerTurn["status"] } };
export type Conversation = { sessionId: string; origin: "new" | "preset" | "restored" | "cached"; turns: AdvisorTurn[] };

// Replace only an exact retry of a failed request; rephrased messages remain real turns.
export function recordTurn(conversation: Conversation, turn: AdvisorTurn, replacesFailedCallId?: string): Conversation {
  const index = replacesFailedCallId ? conversation.turns.findIndex(item => item.failedCallId === replacesFailedCallId && item.text === turn.text) : -1;
  if (index < 0) return { ...conversation, turns: [...conversation.turns, turn] };
  const turns = [...conversation.turns];
  turns[index] = { ...turn, id: turns[index].id, prompt: turns[index].prompt };
  return { ...conversation, turns };
}

export function mergeAnswers(conversation: Conversation, answers: AnswerTurn[]) {
  const turns = [...conversation.turns];
  for (const answer of answers) {
    const index = turns.findIndex(t => t.sourceReplyId === answer.reply_id || t.reply?.id === answer.reply_id);
    const reply = { id: answer.reply_id, text: answer.assistant_text, status: answer.status };
    if (index >= 0) turns[index] = { ...turns[index], reply };
    else turns.push({ id: answer.id, text: answer.user_text, sourceReplyId: answer.reply_id, kind: "message", profileVersion: answer.profile_version, runId: answer.run_id || undefined, reply });
  }
  return { ...conversation, turns };
}
const key = (sessionId: string) => `abl-conversation-v1-${sessionId}`;

export function readConversation(sessionId: string): Conversation | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(sessionId)) || "null");
    if (saved?.sessionId !== sessionId || !Array.isArray(saved.turns) || !saved.turns.length) return;
    if (!saved.turns.every((turn: AdvisorTurn) => turn && typeof turn.id === "string" && typeof turn.text === "string" && Number.isInteger(turn.profileVersion)
      && (turn.prompt === undefined || typeof turn.prompt === "string")
      && (turn.failedCallId === undefined || typeof turn.failedCallId === "string")
      && (turn.questionId === undefined || typeof turn.questionId === "string")
      && (turn.resumePrompt === undefined || typeof turn.resumePrompt === "boolean")
      && (turn.reply === undefined || (typeof turn.reply?.id === "string" && typeof turn.reply?.text === "string")))) return;
    return { sessionId, origin: "cached", turns: saved.turns };
  } catch { /* Unavailable or invalid storage must not block assessment. */ }
}

export function saveConversation(conversation: Conversation) {
  try { sessionStorage.setItem(key(conversation.sessionId), JSON.stringify(conversation)); }
  catch { /* Assessment remains usable if browser storage is unavailable. */ }
}
