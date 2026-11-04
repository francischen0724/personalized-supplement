// Presentation history only. Never use browser messages as confirmed profile data.
export type AdvisorTurn = { id: string; prompt?: string; text: string; profileVersion: number; runId?: string; kind?: "message" | "action"; reply?: { id: string; text: string } };
export type Conversation = { sessionId: string; origin: "new" | "preset" | "restored" | "cached"; turns: AdvisorTurn[] };
const key = (sessionId: string) => `abl-conversation-v1-${sessionId}`;

export function readConversation(sessionId: string): Conversation | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(sessionId)) || "null");
    if (saved?.sessionId !== sessionId || !Array.isArray(saved.turns) || !saved.turns.length) return;
    if (!saved.turns.every((turn: AdvisorTurn) => turn && typeof turn.id === "string" && typeof turn.text === "string" && Number.isInteger(turn.profileVersion)
      && (turn.prompt === undefined || typeof turn.prompt === "string")
      && (turn.reply === undefined || (typeof turn.reply?.id === "string" && typeof turn.reply?.text === "string")))) return;
    return { sessionId, origin: "cached", turns: saved.turns };
  } catch { /* Unavailable or invalid storage must not block assessment. */ }
}

export function saveConversation(conversation: Conversation) {
  try { sessionStorage.setItem(key(conversation.sessionId), JSON.stringify(conversation)); }
  catch { /* Assessment remains usable if browser storage is unavailable. */ }
}
