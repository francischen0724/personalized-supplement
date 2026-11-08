"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, MoreHorizontal, ShoppingBag, UserRound, X } from "lucide-react";
import { LanguageSwitch, useLocale } from "@/lib/i18n";

/**
 * Top bar shared by the AI chat, the standard questionnaire and the report.
 * Desktop shows every action inline; phones keep one row: back, title,
 * the pack, "我的信息" and a small menu for the remaining actions.
 */
export function WorkspaceBar({ title, switchLabel, disabled, showReport, info, pack, onHome, onSwitch, onReport }: {
  title: ReactNode; switchLabel: ReactNode; disabled: boolean; showReport: boolean; info: ReactNode;
  /** The daily pack is the cart: always reachable, with the number of items kept. */
  pack?: { count: number; onOpen: () => void };
  onHome: () => void; onSwitch: () => void; onReport: () => void;
}) {
  const { t, s } = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const infoRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!menuOpen && !infoOpen) return;
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (infoOpen && infoRef.current && !infoRef.current.querySelector(".profile-panel-body")?.contains(target) && !infoRef.current.querySelector("summary")?.contains(target)) setInfoOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMenuOpen(false); setInfoOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [menuOpen, infoOpen]);

  function run(action: () => void) { setMenuOpen(false); action(); }

  return <nav className="advisor-toolbar workspace-bar" aria-label="评估导航">
    <button className="bar-home" disabled={disabled} onClick={onHome}><ArrowLeft size={18} aria-hidden="true"/><span>{s("home")}</span></button>
    <span className="bar-title">{title}</span>
    {pack && <button className="bar-pack" disabled={disabled} aria-label={pack.count ? t("barPackCount", { n: pack.count }) : t("barPack")} onClick={pack.onOpen}>
      <ShoppingBag size={18} aria-hidden="true"/><span className="bar-label">{s("barPack")}</span>{pack.count > 0 && <span className="bar-pack-count" aria-hidden="true">{pack.count}</span>}
    </button>}
    <details ref={infoRef} className="toolbar-profile" open={infoOpen} onToggle={e => setInfoOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary aria-label={t("myInfo")}><UserRound size={18} aria-hidden="true" className="bar-icon"/><span className="bar-label">{s("myInfo")}</span><ChevronDown size={15} aria-hidden="true" className="bar-chevron"/></summary>
      <div className="profile-panel" role="dialog" aria-label={t("myInfo")}>
        <div className="profile-panel-body" onClick={e => { if ((e.target as HTMLElement).closest("button")) setInfoOpen(false); }}>
          <header className="profile-panel-head"><strong>{s("myInfo")}</strong><button className="profile-panel-close" aria-label={t("closeInfo")} onClick={() => setInfoOpen(false)}><X size={18}/></button></header>
          {info}
        </div>
      </div>
    </details>
    <div ref={menuRef} className={`bar-actions ${menuOpen ? "open" : ""}`}>
      <button className="bar-menu-toggle" aria-label={t("more")} aria-expanded={menuOpen} aria-controls="workspace-bar-menu" onClick={() => setMenuOpen(v => !v)}><MoreHorizontal size={20}/></button>
      <div className="bar-menu" id="workspace-bar-menu">
        <button className="bar-action" disabled={disabled} onClick={() => run(onSwitch)}>{switchLabel}</button>
        {showReport && <button className="bar-action" disabled={disabled} onClick={() => run(onReport)}>{s("report")}</button>}
        <LanguageSwitch className="bar-lang"/>
      </div>
    </div>
  </nav>;
}
