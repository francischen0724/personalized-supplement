"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";

// RxTerms supplies names only. Suitability remains the responsibility of the backend.
export function MedicationPicker({ onClose, onSubmit }: { onClose: () => void; onSubmit: (names: string[]) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const term = query.trim();
    setResults([]);
    if (term.length < 2) { setStatus("idle"); return; }
    setStatus("loading");
    const controller = new AbortController();
    let expired = false;
    const timer = window.setTimeout(async () => {
      const timeout = window.setTimeout(() => { expired = true; controller.abort(); }, 8000);
      try {
        const url = new URL("https://clinicaltables.nlm.nih.gov/api/rxterms/v3/search");
        url.searchParams.set("terms", term); url.searchParams.set("maxList", "30");
        const response = await fetch(url, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" });
        if (!response.ok) throw new Error("lookup unavailable");
        const data: unknown = await response.json();
        if (!Array.isArray(data) || !Array.isArray(data[3]) || !data[3].every((row: unknown) => Array.isArray(row) && typeof row[0] === "string")) throw new Error("invalid lookup");
        if (!controller.signal.aborted) { setResults([...new Set<string>(data[3].map((row: string[]) => row[0]))]); setStatus("done"); }
      } catch { if (!controller.signal.aborted || expired) setStatus("error"); }
      finally { window.clearTimeout(timeout); }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);
  const toggle = (name: string) => setSelected(previous => previous.includes(name) ? previous.filter(item => item !== name) : [...previous, name]);
  return createPortal(<dialog className="medication-dialog" ref={dialog} aria-labelledby="medication-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header><h2 id="medication-title">选择正在使用的药物</h2><button aria-label="关闭药物选择" onClick={onClose}><X size={20}/></button></header>
    <div className="medication-search"><Search size={18}/><input autoFocus aria-label="搜索药物" placeholder="搜索英文药名，例如 metformin…" maxLength={80} value={query} onChange={event => setQuery(event.target.value)}/></div>
    <p className="medication-source">药名搜索来自美国 NLM RxTerms；检索词会发送给该服务。这里只记录药名，不判断药物相互作用。</p>
    {selected.length > 0 && <div className="selected-medications" aria-label="已选药物">{selected.map(name => <button key={name} onClick={() => toggle(name)}>{name}<X size={13}/></button>)}</div>}
    <div className="medication-results" aria-live="polite">
      {status === "idle" && <p>输入至少两个字符，搜索并选择药名。</p>}
      {status === "loading" && <p>正在搜索药名…</p>}
      {status === "error" && <p role="alert">暂时无法搜索。可以更换检索词重试，或直接填写名称。</p>}
      {status === "done" && !results.length && <p>没有找到匹配药名。可以尝试通用名，或直接填写名称。</p>}
      <div className="medication-grid">{results.map(name => <label key={name}><input type="checkbox" checked={selected.includes(name)} onChange={() => toggle(name)}/><span>{name}</span></label>)}</div>
    </div>
    {query.trim() && status !== "loading" && !results.includes(query.trim()) && <button className="manual-medication" onClick={() => { if (!selected.includes(query.trim())) setSelected(previous => [...previous, query.trim()]); }}>记录我填写的名称：{query.trim()}</button>}
    <footer><span>已选 {selected.length} 项</span><button className="button primary" disabled={!selected.length} onClick={() => onSubmit(selected)}>发送所选药物</button></footer>
  </dialog>, document.body);
}
