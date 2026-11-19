"use client";
import { useEffect, useState } from "react";
import { Leaf } from "lucide-react";
import type { Config, ConfirmRequest, PendingProposal } from "@/lib/types";
import { fieldValue } from "@/lib/display";

export const INTAKE_INTRO = "你好，我是 ABL Advisor。\n我会问几个关于饮食、作息和目标的问题，一起了解适合你的模拟营养方案。";

/**
 * Advisor text that writes itself out from left to right, like a reply being typed.
 * Used for questions the server words itself (the opening, a round asked after a
 * switch); replies from the language model already stream in.
 */
export function TypedText({ text, className, speed = 32, maxDuration = 2200 }: { text: string; className?: string; speed?: number; maxDuration?: number }) {
  const [length, setLength] = useState(0);
  useEffect(() => {
    if (!window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setLength(text.length); return; }
    setLength(0);
    const start = performance.now(), duration = Math.min(maxDuration, text.length * speed);
    const timer = window.setInterval(() => {
      const next = Math.min(text.length, Math.ceil(text.length * (performance.now() - start) / duration));
      setLength(next);
      if (next === text.length) window.clearInterval(timer);
    }, 24);
    return () => window.clearInterval(timer);
  }, [text, speed, maxDuration]);
  return <p className={className} aria-label={text}><span aria-hidden="true">{text.slice(0, length)}{length < text.length && <span className="typing-cursor"/>}</span></p>;
}

// Deterministic question presentation; natural answers use the separate provider stream.
export function RevealedQuestion({ text, opening = false }: { text: string; opening?: boolean }) {
  const full = opening ? `${INTAKE_INTRO}\n\n先从这里开始：${text}` : text;
  const [length, setLength] = useState(0);
  useEffect(() => {
    if (!window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setLength(full.length); return; }
    setLength(0);
    const start = performance.now(), duration = opening ? 1500 : Math.min(650, full.length * 18);
    const timer = window.setInterval(() => {
      const next = Math.min(full.length, Math.ceil(full.length * (performance.now() - start) / duration));
      setLength(next);
      if (next === full.length) window.clearInterval(timer);
    }, 20);
    return () => window.clearInterval(timer);
  }, [full, opening]);
  return <><h2 className="revealed-question" aria-label={text}>{full.slice(0, length)}{length < full.length && <span className="typing-cursor" aria-hidden="true"/>}</h2><span className="sr-only" role="status">{length === full.length ? text : ""}</span></>;
}

export function ConversationalConflict({ proposal, config, disabled, onConfirm }: {
  proposal: PendingProposal; config: Config; disabled: boolean; onConfirm: (payload: Pick<ConfirmRequest, "proposal_id" | "resolutions">, answer: string, prompt: string) => void;
}) {
  const [resolutions, setResolutions] = useState<NonNullable<ConfirmRequest["resolutions"]>>({});
  const entries = Object.entries(proposal.conflicts || {});
  const current = entries.find(([key]) => !resolutions[key]);
  if (!current) return null;
  const [key, conflict] = current;
  const field = config.fields.fields.find(item => item.id === key)!;
  const old = fieldValue(field, conflict.previous.value);
  const proposed = conflict.proposed.status === "known" ? fieldValue(field, conflict.proposed.value) : "还不明确";
  const prompt = `关于${field.label}，之前记录的是“${old}”，这次你说“${proposal.quotes?.[key] || proposed}”。现在以哪次情况为准？`;
  const choose = (value: "keep_existing" | "use_proposed") => {
    const next = { ...resolutions, [key]: value };
    if (entries.every(([id]) => next[id])) {
      const summary = entries.map(([id]) => `${config.fields.fields.find(item => item.id === id)!.label}：${next[id] === "use_proposed" ? "采用新情况" : "保留之前"}`).join("；");
      onConfirm({ proposal_id: proposal.id, resolutions: next }, summary, prompt);
    } else setResolutions(next);
  };
  return <section className="chat-assistant-message" aria-label="澄清资料变化"><span className="message-avatar"><Leaf size={21}/></span><div className="message-body"><h2>{prompt}</h2>
    <div className="chat-options"><button disabled={disabled} onClick={() => choose("use_proposed")}>采用新情况</button><button disabled={disabled} onClick={() => choose("keep_existing")}>保留之前</button></div>
  </div></section>;
}
