import { useGame } from "../context";
import { RANK_OF, multipliers, xpToNext } from "../game";
import { useAiImage } from "../ai/images";
import { Bar } from "./ui";

export type View = "dailies" | "todos" | "rewards" | "hero" | "items" | "battle" | "status" | "analytics" | "tutorial" | "settings" | "gallery" | "monsters" | "companions";

// Gamer tabs sit at the top of the ribbon, Manager tabs at the bottom.
const GAMER: [View, string, string][] = [
  ["dailies", "📅", "Dailies"],
  ["todos", "📝", "To-Dos"],
  ["rewards", "🛒", "Shop"],
  ["hero", "🛡️", "Hero"],
  ["companions", "🐾", "Companions"],
  ["battle", "🐉", "Battle"],
  ["status", "📊", "Status"],
];
const MANAGER: [View, string, string][] = [
  ["gallery", "🖼️", "Gallery"],
  ["items", "🗂️", "Items"],
  ["monsters", "👹", "Monsters"],
  ["analytics", "📈", "Analytics"],
  ["tutorial", "📖", "Tutorial"],
  ["settings", "⚙️", "Settings"],
];
export const NAV = [...GAMER, ...MANAGER];

export function Ribbon({ view, setView }: { view: View; setView: (v: View) => void }) {
  const tab = ([v, icon, label]: [View, string, string]) => (
    <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)} title={label}>
      <span className="ribbon-icon">{icon}</span>
      {label}
    </button>
  );
  return (
    <nav className="ribbon">
      {GAMER.map(tab)}
      <div className="ribbon-split" />
      {MANAGER.map(tab)}
    </nav>
  );
}

/** Name, rank, motto and the three bars: in the header, and under the hero on the Hero page. */
export function HeroInfo() {
  const { state } = useGame();
  const c = state.character;
  const rank = RANK_OF(state);
  return (
    <>
      <div className="name-row">
        <h1>{c.name}</h1>
        <span className="rank-chip" style={{ color: rank.color, borderColor: rank.color + "66" }}>
          {rank.letter} Rank
        </span>
        {c.title && <span className="title-chip">{c.title}</span>}
      </div>
      {c.motto && <p className="motto">“{c.motto}”</p>}
      <div className="bars three">
        <Bar icon="❤️" label="Health" value={c.hp} max={c.maxHp} color="var(--hp)" />
        <Bar icon="⭐" label="Experience" value={c.xp} max={xpToNext(c.level)} color="var(--xp)" />
        <div className="bar qp-stat">
          <div className="bar-head">
            <span>🧭 Quest Points</span>
          </div>
          <span className="qp-num">{c.questPoints}</span>
        </div>
      </div>
    </>
  );
}

/** Gold, unspent stat points, boosts and rest mode. */
export function HeroPills({ setView }: { setView: (v: View) => void }) {
  const { state } = useGame();
  const c = state.character;
  const m = multipliers(state);
  return (
    <>
      <div className="gold-pill">💰 {c.gold}</div>
      {c.statPoints > 0 && (
        <button className="points-pill" onClick={() => setView("status")}>
          ✦ {c.statPoints} stat point{c.statPoints > 1 ? "s" : ""} to spend
        </button>
      )}
      {(m.xp > 1 || m.gold > 1) && (
        <div className="boost-pill">
          🧪 Boost active{m.xp > 1 ? ` · XP ×${m.xp}` : ""}
          {m.gold > 1 ? ` · Gold ×${m.gold}` : ""}
        </div>
      )}
      {state.settings.restMode && <div className="rest-pill">💤 Resting: dailies can't hurt you</div>}
    </>
  );
}

export function Header({ setView }: { setView: (v: View) => void }) {
  const { state } = useGame();
  const c = state.character;
  const aiImg = useAiImage(c.ai?.image);
  return (
    <header className="hero">
      <div
        className="banner"
        style={c.banner ? { backgroundImage: `linear-gradient(180deg, transparent 40%, #16171b), url(${c.banner})` } : undefined}
      />
      <div className="hero-row">
        <div className="hero-avatar">
          {c.avatar ? (
            <img className="avatar" src={c.avatar} alt="" style={{ width: 112, height: 112 }} />
          ) : (
            <div className="avatar hero-portrait">{aiImg ? <div className="ai-portrait" style={{ backgroundImage: `url(${aiImg})` }} /> : <span className="portrait-empty">👤</span>}</div>
          )}
          <div className="level-badge">LV {c.level}</div>
        </div>
        <div className="hero-main">
          <HeroInfo />
        </div>
        <div className="hero-side">
          <HeroPills setView={setView} />
        </div>
      </div>
    </header>
  );
}
