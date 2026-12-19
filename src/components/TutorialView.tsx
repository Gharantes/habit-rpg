export function TutorialView() {
  return (
    <section className="card">
      <h3 className="card-title">📖 Rules of the realm</h3>
      <ul className="hint">
        <li>Each level needs a bit more XP than the last. Leveling up fully restores health.</li>
        <li>Dailies give +2% XP & gold per streak day (max +50%).</li>
        <li>Every attribute level costs 5 more points than the previous one.</li>
        <li>At 0 HP you faint: you lose this level's XP and 10% of your gold.</li>
      </ul>
    </section>
  );
}
