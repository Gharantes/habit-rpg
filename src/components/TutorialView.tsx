const RULES = [
  { icon: "⭐", title: "Leveling", color: "var(--xp)", stat: "Full HP", caption: "on every level up", text: "Each level needs a bit more XP than the last." },
  { icon: "🔥", title: "Streaks", color: "var(--accent)", stat: "+2%", caption: "XP & gold per streak day", text: "Keep your dailies going to stack it, up to +50%." },
  { icon: "📈", title: "Attributes", color: "var(--energy)", stat: "+5 pts", caption: "more for each attribute level", text: "Every level costs 5 more points than the one before." },
  { icon: "💀", title: "Fainting", color: "var(--hp)", stat: "−10%", caption: "gold lost at 0 HP", text: "You also lose all XP earned toward this level." },
];

export function TutorialView() {
  return (
    <section className="tutorial">
      <header>
        <h2>Rules of the realm</h2>
        <p>What every adventurer should know before setting out.</p>
      </header>
      <div className="rule-grid">
        {RULES.map((r) => (
          <article key={r.title} className="rule" style={{ "--rule": r.color } as React.CSSProperties}>
            <div className="rule-head"><span>{r.icon}</span>{r.title}</div>
            <div className="rule-stat">{r.stat}</div>
            <div className="rule-caption">{r.caption}</div>
            <p>{r.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
