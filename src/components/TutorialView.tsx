const RULES = [
  { icon: "⭐", title: "Leveling", color: "var(--xp)", text: "Each level needs a bit more XP than the last. Leveling up fully restores health." },
  { icon: "🔥", title: "Streaks", color: "var(--accent)", text: "Dailies give +2% XP & gold per streak day, up to +50%." },
  { icon: "📈", title: "Attributes", color: "var(--energy)", text: "Every attribute level costs 5 more points than the previous one." },
  { icon: "💀", title: "Fainting", color: "var(--hp)", text: "At 0 HP you faint: you lose this level's XP and 10% of your gold." },
];

export function TutorialView() {
  return (
    <section className="tutorial">
      <h2>📖 Rules of the realm</h2>
      <p className="tutorial-sub">What every adventurer should know before setting out.</p>
      <ul>
        {RULES.map((r) => (
          <li key={r.title} style={{ "--rule": r.color } as React.CSSProperties}>
            <span className="rule-icon">{r.icon}</span>
            <div>
              <strong>{r.title}</strong>
              <p>{r.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
