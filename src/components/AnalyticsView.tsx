import { useState } from "react";
import { useGame } from "../context";
import { addDays, attrLevel, isDueOn, gameToday, parseKey, perClick, skillLevel, xpToNext } from "../game";
import type { DayStats } from "../types";

const RANGES: [number, string][] = [
  [1, "Today"],
  [7, "Week"],
  [14, "2 Weeks"],
  [30, "Month"],
];

const EMPTY: DayStats = { xp: 0, gold: 0, tasks: 0, ups: 0, downs: 0, dmg: 0 };

function sum(days: string[], byDay: Record<string, DayStats>) {
  return days.reduce(
    (a, d) => {
      const x = byDay[d] ?? EMPTY;
      return { xp: a.xp + x.xp, gold: a.gold + x.gold, tasks: a.tasks + x.tasks, ups: a.ups + x.ups, downs: a.downs + x.downs, dmg: a.dmg + x.dmg };
    },
    { ...EMPTY },
  );
}

function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev && !now) return <span className="delta flat">–</span>;
  if (!prev) return <span className="delta up">new</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  return <span className={`delta ${pct > 0 ? "up" : pct < 0 ? "down" : "flat"}`}>{pct > 0 ? "▲" : pct < 0 ? "▼" : ""} {Math.abs(pct)}%</span>;
}

/** Single-series bar chart with hover values. */
function Bars({ days, values, unit }: { days: string[]; values: number[]; unit: string }) {
  const max = Math.max(1, ...values);
  const nice = Math.ceil(max / 5) * 5 || 5;
  return (
    <div className="chart">
      <div className="chart-y">
        <span>{nice}</span>
        <span>{Math.round(nice / 2)}</span>
        <span>0</span>
      </div>
      <div className="chart-plot">
        <div className="grid-line" style={{ bottom: "50%" }} />
        {values.map((v, i) => (
          <div key={days[i]} className="bar-col" tabIndex={0}>
            <div className="bar-v" style={{ height: `${(v / nice) * 100}%` }} />
            <div className="tip">
              <b>
                {v} {unit}
              </b>
              <span>{parseKey(days[i]).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
            </div>
            {(days.length <= 14 || i % 5 === 0 || i === days.length - 1) && (
              <span className="bar-x">{days.length <= 7 ? parseKey(days[i]).toLocaleDateString(undefined, { weekday: "short" }) : parseKey(days[i]).getDate()}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsView() {
  const { state, today } = useGame();
  const [range, setRange] = useState(7);
  const days = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1));
  const prevDays = days.map((d) => addDays(d, -range));
  const cur = sum(days, state.stats.byDay);
  const prev = sum(prevDays, state.stats.byDay);
  const chartDays = range === 1 ? Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)) : days;
  const activeDays = days.filter((d) => (state.stats.byDay[d]?.tasks ?? 0) + (state.stats.byDay[d]?.ups ?? 0) > 0).length;

  const dailyRows = state.tasks
    .filter((t) => t.kind === "daily" && !perClick(t))
    .map((t) => {
      if (t.kind !== "daily") return null;
      const created = gameToday(state.settings, t.createdAt);
      const dueDays = days.filter((d) => d >= created && isDueOn(t, d) && d <= today);
      const done = dueDays.filter((d) => t.history.includes(d)).length;
      return { id: t.id, title: t.title, due: dueDays.length, done, rate: dueDays.length ? done / dueDays.length : 0, streak: t.streak };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.rate - a.rate);

  const habitRows = state.tasks
    .filter((t) => t.kind === "daily" && perClick(t))
    .map((t) => {
      if (t.kind !== "daily") return null;
      const n = days.reduce((a, d) => a + (t.counts[d] ?? 0), 0);
      return { id: t.id, title: t.title, up: t.negative ? 0 : n, down: t.negative ? n : 0 };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.up - a.up);

  const attrs = state.attributes
    .map((a) => ({ ...a, lvl: attrLevel(state.character.attrs[a.id] ?? 0).level, pts: state.character.attrs[a.id] ?? 0 }))
    .sort((a, b) => b.pts - a.pts);
  const skills = state.skills
    .map((k) => ({ ...k, lvl: skillLevel(state.character.skillXp[k.id] ?? 0).level, xp: state.character.skillXp[k.id] ?? 0 }))
    .sort((a, b) => b.xp - a.xp);
  const maxPts = Math.max(1, ...attrs.map((a) => a.pts));
  const maxSkill = Math.max(1, ...skills.map((a) => a.xp));
  const c = state.character;
  const s = state.stats;

  return (
    <div className="analytics">
      <div className="range-row">
        <div className="tabs-mini">
          {RANGES.map(([n, label]) => (
            <button key={n} className={range === n ? "on" : ""} onClick={() => setRange(n)}>
              {label}
            </button>
          ))}
        </div>
        <span className="hint">Compared with the previous {range === 1 ? "day" : `${range} days`}.</span>
      </div>

      <div className="tiles">
        <Tile icon="⭐" label="XP earned" value={cur.xp} prev={prev.xp} />
        <Tile icon="✅" label="Tasks completed" value={cur.tasks} prev={prev.tasks} />
        <Tile icon="🔁" label="Good habit taps" value={cur.ups} prev={prev.ups} />
        <Tile icon="💰" label="Gold earned" value={cur.gold} prev={prev.gold} />
        <Tile icon="💔" label="Damage taken" value={cur.dmg} prev={prev.dmg} invert />
        <div className="tile">
          <div className="tile-head">📆 Active days</div>
          <div className="tile-value">
            {activeDays}
            <small>/{range}</small>
          </div>
          <div className="hint">daily XP avg {Math.round(cur.xp / range)}</div>
        </div>
      </div>

      <div className="charts">
        <section className="card">
          <h3 className="card-title">⭐ XP per day</h3>
          <Bars days={chartDays} values={chartDays.map((d) => state.stats.byDay[d]?.xp ?? 0)} unit="XP" />
        </section>
        <section className="card">
          <h3 className="card-title">✅ Tasks per day</h3>
          <Bars days={chartDays} values={chartDays.map((d) => state.stats.byDay[d]?.tasks ?? 0)} unit="tasks" />
        </section>
      </div>

      <div className="charts">
        <section className="card">
          <h3 className="card-title">📅 Daily performance</h3>
          {dailyRows.length ? (
            <table className="perf">
              <thead>
                <tr>
                  <th>Daily</th>
                  <th>Done</th>
                  <th>Rate</th>
                  <th>Streak</th>
                </tr>
              </thead>
              <tbody>
                {dailyRows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td className="num-cell">
                      {r.done}/{r.due}
                    </td>
                    <td>
                      <div className="rate">
                        <div className="bar-track thin">
                          <div className="bar-fill" style={{ width: `${r.rate * 100}%`, background: "var(--accent)" }} />
                        </div>
                        <span>{r.due ? Math.round(r.rate * 100) + "%" : "–"}</span>
                      </div>
                    </td>
                    <td className="num-cell">🔥 {r.streak}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">No dailies.</p>
          )}
          {habitRows.length > 0 && (
            <table className="perf" style={{ marginTop: 14 }}>
              <thead>
                <tr>
                  <th>Habit</th>
                  <th>Good</th>
                  <th>Slips</th>
                </tr>
              </thead>
              <tbody>
                {habitRows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td className="num-cell good">+{r.up}</td>
                    <td className="num-cell bad">−{r.down}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="card">
          <h3 className="card-title">🏋️ Top attributes & skills</h3>
          {attrs.map((a) => (
            <div key={a.id} className="hbar">
              <span className="hbar-label">
                {a.icon} {a.name}
              </span>
              <div className="hbar-track">
                <div className="hbar-fill" style={{ width: `${(a.pts / maxPts) * 100}%`, background: a.color }} />
              </div>
              <span className="hbar-val">
                Lv {a.lvl} · {a.pts}
              </span>
            </div>
          ))}
          <div style={{ height: 12 }} />
          {skills.map((k) => (
            <div key={k.id} className="hbar">
              <span className="hbar-label">
                {k.icon} {k.name}
              </span>
              <div className="hbar-track">
                <div className="hbar-fill" style={{ width: `${(k.xp / maxSkill) * 100}%`, background: k.color }} />
              </div>
              <span className="hbar-val">
                Lv {k.lvl} · {k.xp} XP
              </span>
            </div>
          ))}
        </section>
      </div>

      <div className="charts">
        <section className="card">
          <h3 className="card-title">🏆 Records</h3>
          <div className="records">
            <Rec label="Level" value={c.level} sub={`${c.xp}/${xpToNext(c.level)} XP`} />
            <Rec label="Total XP" value={s.totalXp} />
            <Rec label="Tasks done" value={s.tasksCompleted} />
            <Rec label="Best streak" value={Math.max(0, ...state.tasks.map((t) => (t.kind === "daily" ? t.bestStreak : 0)))} />
            <Rec label="Battles won" value={s.battlesWon} />
            <Rec label="Quests completed" value={s.questsCompleted} />
            <Rec label="Items crafted" value={s.itemsCrafted} />
            <Rec label="Faints" value={s.faints} />
          </div>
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

function Tile({ icon, label, value, prev, invert }: { icon: string; label: string; value: number; prev: number; invert?: boolean }) {
  return (
    <div className={`tile ${invert ? "invert" : ""}`}>
      <div className="tile-head">
        {icon} {label}
      </div>
      <div className="tile-value">{value.toLocaleString()}</div>
      <Delta now={value} prev={prev} />
    </div>
  );
}
