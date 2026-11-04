"use client";
import { useEffect, useState } from "react";

// Presentation of a completed, validated reply. Never treats partial JSON as profile data.
export function ProgressiveText({ text, animate = false }: { text: string; animate?: boolean }) {
  const [length, setLength] = useState(animate ? 0 : text.length);
  useEffect(() => {
    if (!animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setLength(text.length); return; }
    setLength(0);
    const start = Date.now(), duration = Math.min(2400, Math.max(350, text.length * 12));
    const timer = window.setInterval(() => {
      const next = Math.min(text.length, Math.ceil(text.length * (Date.now() - start) / duration));
      setLength(next);
      if (next === text.length) window.clearInterval(timer);
    }, 24);
    return () => window.clearInterval(timer);
  }, [text, animate]);
  const revealing = animate && length < text.length;
  return <p className="progressive-text" data-revealing={revealing}>{animate ? text.slice(0, length) : text}{revealing && <span className="typing-cursor" aria-hidden="true"/>}</p>;
}
