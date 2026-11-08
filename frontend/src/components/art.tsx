/* Original supplement illustrations for the home picture wall and the pack cart.
   Flat SVG shapes only: no photos, no third-party artwork. */

type Kind = "softgel" | "tablet" | "capsule" | "sachet" | "citrus" | "leaf" | "glass" | "scoop" | "drop" | "week";

export function SupplementArt({ kind, className }: { kind: Kind; className?: string }) {
  const common = { viewBox: "0 0 160 160", className, "aria-hidden": true as const, focusable: false as const };
  switch (kind) {
    case "softgel": return <svg {...common}><ellipse cx="62" cy="70" rx="34" ry="18" transform="rotate(-25 62 70)" fill="#E2A43A"/><ellipse cx="54" cy="64" rx="12" ry="4" transform="rotate(-25 54 64)" fill="#F6D9A0"/><ellipse cx="104" cy="104" rx="34" ry="18" transform="rotate(20 104 104)" fill="#D89128"/><ellipse cx="96" cy="98" rx="12" ry="4" transform="rotate(20 96 98)" fill="#F3CF8E"/></svg>;
    case "tablet": return <svg {...common}><circle cx="58" cy="62" r="26" fill="#FFFDF8"/><line x1="40" y1="62" x2="76" y2="62" stroke="#E4DCCB" strokeWidth="3" strokeLinecap="round"/><circle cx="104" cy="96" r="22" fill="#FFFDF8"/><line x1="89" y1="96" x2="119" y2="96" stroke="#E4DCCB" strokeWidth="3" strokeLinecap="round"/><circle cx="64" cy="118" r="14" fill="#F7F1E4"/></svg>;
    case "capsule": return <svg {...common}><g transform="rotate(-35 80 80)"><path d="M44 66 h36 v28 h-36 a14 14 0 0 1 0 -28z" fill="#1E3A2F"/><path d="M80 66 h36 a14 14 0 0 1 0 28 h-36z" fill="#FBFBF7"/></g><g transform="rotate(25 100 120)"><path d="M70 110 h28 v22 h-28 a11 11 0 0 1 0 -22z" fill="#93A98B"/><path d="M98 110 h28 a11 11 0 0 1 0 22 h-28z" fill="#FBFBF7"/></g></svg>;
    case "sachet": return <svg {...common}><path d={SACHET} fill="#FBFBF7"/><text x="80" y="76" textAnchor="middle" fontSize="18" fontFamily="var(--font-serif), serif" fill="#1E3A2F" letterSpacing="3">ABL</text><line x1="62" y1="88" x2="98" y2="88" stroke="#93A98B" strokeWidth="1.5"/></svg>;
    case "citrus": return <svg {...common}><circle cx="80" cy="80" r="46" fill="#F0B23E"/><circle cx="80" cy="80" r="40" fill="#F7D27A"/><g stroke="#F0B23E" strokeWidth="3"><line x1="80" y1="42" x2="80" y2="118"/><line x1="42" y1="80" x2="118" y2="80"/><line x1="53" y1="53" x2="107" y2="107"/><line x1="107" y1="53" x2="53" y2="107"/></g><circle cx="80" cy="80" r="6" fill="#FBEBC0"/></svg>;
    case "leaf": return <svg {...common}><path d="M80 140 C82 100 78 70 92 26" fill="none" stroke="#E6ECDC" strokeWidth="2"/><path d="M90 52 C64 44 64 22 88 14 C102 34 100 44 90 52Z" fill="#B9C8B0"/><path d="M84 84 C58 80 56 58 64 48 C86 52 92 70 84 84Z" fill="#93A98B"/><path d="M82 112 C94 88 114 88 124 92 C116 110 100 118 82 112Z" fill="#B9C8B0"/></svg>;
    case "glass": return <svg {...common}><path d="M52 34 h48 l-6 96 h-36z" fill="#FFFFFF" fillOpacity="0.5"/><path d="M55 72 h42 l-3.5 58 h-35z" fill="#FFFFFF" fillOpacity="0.85"/><circle cx="120" cy="122" r="12" fill="#FFFDF8"/></svg>;
    case "scoop": return <svg {...common}><path d="M40 92 a30 22 0 0 0 60 0z" fill="#FBFBF7"/><path d="M44 92 C50 72 90 72 96 92z" fill="#E9DDC1"/><rect x="98" y="86" width="44" height="10" rx="5" fill="#FBFBF7"/></svg>;
    case "drop": return <svg {...common}><path d="M80 30 C100 62 112 80 112 98 a32 32 0 0 1 -64 0 C48 80 60 62 80 30z" fill="#E2A43A"/><ellipse cx="68" cy="96" rx="7" ry="12" fill="#F6D9A0"/></svg>;
    case "week": return <svg {...common}><rect x="12" y="60" width="136" height="44" rx="10" fill="#FBFBF7"/><g fill="#E6ECDC">{[20, 38, 56, 74, 92, 110, 128].map(x => <rect key={x} x={x} y="67" width="14" height="30" rx="4"/>)}</g><g fill="#E2A43A"><circle cx="27" cy="78" r="3.5"/><circle cx="45" cy="78" r="3.5"/><circle cx="63" cy="78" r="3.5"/></g><g fill="#1E3A2F"><circle cx="27" cy="88" r="3"/><circle cx="45" cy="88" r="3"/></g></svg>;
  }
}

const SACHET = "M44 28 l8 6 l8 -6 l8 6 l8 -6 l8 6 l8 -6 l8 6 l8 -6 l8 6 l8 -6 V132 l-8 -6 l-8 6 l-8 -6 l-8 6 l-8 -6 l-8 6 l-8 -6 l-8 6 l-8 -6 l-8 6z";

/** The ABL daily sachet used as the pack's mark. */
export function PackGlyph({ size = 56, fill = "#E6ECDC" }: { size?: number; fill?: string }) {
  return <svg width={size} height={size} viewBox="0 0 160 160" aria-hidden="true" focusable="false" className="pack-glyph"><path d={SACHET} fill={fill}/><text x="80" y="88" textAnchor="middle" fontSize="22" fontFamily="var(--font-serif), serif" fill="#1E3A2F" letterSpacing="3">ABL</text></svg>;
}

const formArt: Record<"capsule" | "tablet" | "sachet", { kind: Kind; bg: string }> = {
  sachet: { kind: "scoop", bg: "#EAD9B8" },
  tablet: { kind: "tablet", bg: "#EBCFC4" },
  capsule: { kind: "softgel", bg: "#CFDDE3" },
};

export function ProductArt({ form }: { form: "capsule" | "tablet" | "sachet" }) {
  const art = formArt[form];
  return <span className="product-tile" style={{ background: art.bg }}><SupplementArt kind={art.kind}/></span>;
}

const KINDS: Kind[] = ["softgel", "sachet", "citrus", "tablet", "leaf", "week", "capsule", "glass", "drop", "scoop"];
const TILE_COLORS = ["#C9D6C1", "#EBCFC4", "#EAD9B8", "#CFDDE3", "#2F4A3A", "#F1E6A8", "#E6ECDC", "#BFD8D0", "#DCCFE0", "#F3F4EE"];
const HEIGHTS = [260, 200, 300, 220, 280, 180, 240, 320, 210, 260, 190, 300];
const TILES = Array.from({ length: 36 }, (_, i) => ({ kind: KINDS[(i * 7) % KINDS.length], color: TILE_COLORS[(i * 3 + 1) % TILE_COLORS.length], height: HEIGHTS[i % HEIGHTS.length] }));

/** Pinterest-style wall of supplement illustrations; purely decorative. */
export function PictureWall() {
  return <div className="picture-wall" aria-hidden="true">
    {TILES.map((tile, i) => <div key={i} className="wall-tile" style={{ background: tile.color, height: tile.height }}><SupplementArt kind={tile.kind}/></div>)}
  </div>;
}
