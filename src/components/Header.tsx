import { useGame } from "../context";
import { attrLevel, xpToNext } from "../game";
import { Avatar, Bar } from "./ui";

export type View = "board" | "character" | "settings";

export function Header({ view, setView }: { view: View; setView: (v: View) => void }) {
  const { state } = useGame();
  const c = state.character;
  return (
    <header className="hero">
      <div
        className="banner"
        style={c.banner ? { backgroundImage: `linear-gradient(180deg, transparent 40%, #191919), url(${c.banner})` } : undefined}
      />
      <div className="hero-row">
        <div className="hero-avatar">
          <Avatar src={c.avatar} name={c.name} size={112} />
          <div className="level-badge">LV {c.level}</div>
        </div>
        <div className="hero-main">
          <h1>{c.name}</h1>
          {c.motto && <p className="motto">“{c.motto}”</p>}
          <div className="bars">
            <Bar icon="❤️" label="Health" value={c.hp} max={c.maxHp} color="var(--hp)" />
            <Bar icon="⭐" label="Experience" value={c.xp} max={xpToNext(c.level)} color="var(--xp)" />
          </div>
        </div>
        <div className="hero-side">
          <div className="gold-pill">💰 {c.gold}</div>
          <div className="attr-mini">
            {state.attributes.map((a) => (
              <span key={a.id} title={`${a.name}: ${c.attrs[a.id] ?? 0} points`} style={{ color: a.color }}>
                {a.icon} {a.short} <b>{attrLevel(c.attrs[a.id] ?? 0).level}</b>
              </span>
            ))}
          </div>
          {state.settings.restMode && <div className="rest-pill">💤 Resting: dailies can't hurt you</div>}
        </div>
      </div>
      <nav className="nav">
        {(
          [
            ["board", "⚔️ Quests"],
            ["character", "🛡️ Character"],
            ["settings", "⚙️ Settings"],
          ] as [View, string][]
        ).map(([v, label]) => (
          <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
            {label}
          </button>
        ))}
      </nav>
    </header>
  );
}
