import { useGame } from "../context";
import { addDays, attrLevel, gameToday, isDueOn, parseKey, xpToNext } from "../game";
import type { Daily } from "../types";
import { RadarChart } from "./RadarChart";

const DOW = ["S", "M", "T", "W", "T", "F", "S"];

export function CharacterView() {
  const { state, today } = useGame();
  const c = state.character;
  const levels = state.attributes.map((a) => {
    const l = attrLevel(c.attrs[a.id] ?? 0);
    return l.level + l.into / l.need;
  });
  const dailies = state.tasks.filter((t): t is Daily => t.kind === "daily");
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const bestStreak = Math.max(0, ...dailies.map((d) => d.bestStreak));
  const s = state.stats;

  return (
    <div className="sheet">
      <section className="card">
        <h3 className="card-title">📊 Attribute Radar</h3>
        <div className="center">
          <RadarChart attributes={state.attributes} values={levels} />
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">⚔️ Attributes</h3>
        {state.attributes.map((a) => {
          const pts = c.attrs[a.id] ?? 0;
          const l = attrLevel(pts);
          return (
            <div key={a.id} className="attr-row">
              <div className="attr-row-head">
                <span style={{ color: a.color }}>
                  {a.icon} {a.name}
                </span>
                <span className="muted">
                  Lv <b className="fg">{l.level}</b> · {pts} pts
                </span>
              </div>
              <div className="bar-track thin">
                <div className="bar-fill" style={{ width: `${(l.into / l.need) * 100}%`, background: a.color }} />
              </div>
              <div className="hint">
                {l.need - l.into} more to Lv {l.level + 1}
              </div>
            </div>
          );
        })}
        {!state.attributes.length && <p className="muted">No attributes yet.</p>}
      </section>

      <section className="card">
        <h3 className="card-title">🏆 Records</h3>
        <div className="records">
          <Rec label="Level" value={c.level} sub={`${c.xp}/${xpToNext(c.level)} XP`} />
          <Rec label="Total XP earned" value={s.totalXp} />
          <Rec label="Tasks completed" value={s.tasksCompleted} />
          <Rec label="Best daily streak" value={bestStreak} />
          <Rec label="Gold earned" value={s.goldEarned} />
          <Rec label="Gold spent" value={s.goldSpent} />
          <Rec label="Good habit taps" value={s.habitUps} />
          <Rec label="Slips" value={s.habitDowns} />
          <Rec label="Faints" value={s.faints} />
        </div>
      </section>

      <section className="card span2">
        <h3 className="card-title">🔥 Daily Streaks: last 7 days</h3>
        {dailies.length ? (
          <table className="streaks">
            <thead>
              <tr>
                <th />
                {week.map((d) => (
                  <th key={d} className={d === today ? "today" : ""}>
                    {DOW[parseKey(d).getDay()]}
                    <small>{parseKey(d).getDate()}</small>
                  </th>
                ))}
                <th>Streak</th>
                <th>Best</th>
              </tr>
            </thead>
            <tbody>
              {dailies.map((t) => (
                <tr key={t.id}>
                  <td className="streak-name">{t.title}</td>
                  {week.map((d) => {
                    const done = t.history.includes(d);
                    const due = d >= gameToday(state.settings, t.createdAt) && isDueOn(t, d);
                    const cls = done ? "done" : !due ? "rest" : d === today ? "pending" : "miss";
                    return (
                      <td key={d}>
                        <span className={`pip ${cls}`}>{done ? "✓" : cls === "miss" ? "✕" : ""}</span>
                      </td>
                    );
                  })}
                  <td className="num-cell">{t.streak}</td>
                  <td className="num-cell muted">{t.bestStreak}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No dailies yet.</p>
        )}
      </section>

      <section className="card">
        <h3 className="card-title">📜 Chronicle</h3>
        <ul className="log">
          {state.log.slice(0, 80).map((e) => (
            <li key={e.id}>
              <span className="log-icon">{e.icon}</span>
              <span className="log-text">{e.text}</span>
              <span className="log-time">
                {new Date(e.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })}{" "}
                {new Date(e.ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
              </span>
            </li>
          ))}
          {!state.log.length && <li className="muted">Your story begins…</li>}
        </ul>
      </section>
    </div>
  );
}

function Rec({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rec">
      <div className="rec-value">{value.toLocaleString()}</div>
      <div className="rec-label">{label}</div>
      {sub && <div className="hint">{sub}</div>}
    </div>
  );
}
