"use client";
import { ArrowUpRight } from "lucide-react";
import { useLocale } from "@/lib/i18n";
import { PackGlyph, PictureWall } from "./art";

/** Home: picture wall of supplements behind the headline and an empty daily pack. */
export function HomeView({ disabled, hasSession, onStart, onContinue }: {
  disabled: boolean; hasSession: boolean; onStart: (experience: "ai" | "standard") => void; onContinue: () => void;
}) {
  const { s } = useLocale();
  return <section className="home-hero">
    <PictureWall/>
    <div className="home-hero-shade" aria-hidden="true"/>
    <div className="home-hero-inner">
      <div className="home-hero-copy">
        <h1>{s("homeTitle1")}<br/>{s("homeTitle2")}</h1>
        <p>{s("homeLead")}</p>
        {hasSession && <button className="home-continue" disabled={disabled} onClick={onContinue}>{s("continueLast")}<ArrowUpRight size={16}/></button>}
      </div>
      <section className="home-pack" aria-labelledby="home-pack-title">
        <div className="home-pack-head">
          <PackGlyph size={64}/>
          <div><h2 id="home-pack-title">{s("packTitle")}</h2><p>{s("packEmpty")}</p></div>
        </div>
        <ul className="home-pack-slots" aria-hidden="true">
          <li>{s("slotBasic")}</li><li>{s("slotGoal")}</li><li>{s("slotDiet")}</li><li>{s("slotNone")}</li>
        </ul>
        <div className="home-pack-actions">
          <button className="button primary" disabled={disabled} onClick={() => onStart("ai")}>{s("startGuided")}</button>
          <button className="button secondary" disabled={disabled} onClick={() => onStart("standard")}>{s("startStandard")}</button>
        </div>
        <p className="home-pack-fine">{s("homeFine")}</p>
      </section>
    </div>
  </section>;
}
