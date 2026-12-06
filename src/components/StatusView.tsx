import { useEffect, useState } from "react";
import { useGame } from "../context";
import { ACHIEVEMENTS, RANKS, rankProgress } from "../data/world";
import { addDays, attrLevel, gameToday, isDueOn, parseKey, skillLevel, xpToNext } from "../game";
import type { Daily } from "../types";
import { RadarChart } from "./RadarChart";
import { Modal } from "./ui";

const DOW = ["S", "M", "T", "W", "T", "F", "S"];

/** Rank evaluation: score count-up, requirement breakdown, promotion. */
function Evaluation({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useGame();
  const p = rankProgress(state);
  const cur = RANKS[state.character.rank];
  const [shown, setShown] = useState(0);
  const [promoted, setPromoted] = useState(false);
  useEffect(() => {
    let v = 0;
    const id = setInterval(() => {
      v = Math.min(p.score, v + Math.max(1, Math.round(p.score / 30)));
      setShown(v);
      if (v >= p.score) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
  }, [p.score]);
  const grade = shown >= 100 ? "S" : shown >= 85 ? "A" : shown >= 70 ? "B" : shown >= 50 ? "C" : shown >= 30 ? "D" : shown >= 15 ? "E" : "F";
  return (
    <Modal title="Performance Evaluation" onClose={onClose}>
      <div className="eval">
        <div className="eval-label">OVERALL PERFORMANCE</div>
        <div className="eval-score">{shown}</div>
        <div className="eval-grade">Grade {grade}</div>
        {promoted ? (
          <div className="eval-rank promoted" style={{ borderColor: cur.color }}>
            <div className="eval-label">🎉 RANK PROMOTION 🎉</div>
            <div className="eval-letter" style={{ color: cur.color }}>
              {cur.letter} Rank
            </div>
            <div>{cur.title}</div>
            <p className="hint">+{100 * state.character.rank} gold · +3 stat points · better market stock</p>
          </div>
        ) : (
          <div className="eval-rank" style={{ borderColor: cur.color }}>
            <div className="eval-label">CURRENT RANK</div>
            <div className="eval-letter" style={{ color: cur.color }}>
              {cur.letter} Rank
            </div>
            <div>{cur.title}</div>
          </div>
        )}
        {p.next && !promoted && (
          <>
            <h4 className="sub">Requirements for {p.next.letter} Rank</h4>
            {p.items.map((i) => (
              <div key={i.key} className="req">
                <div className="req-head">
                  <span>
                    {i.have >= i.need ? "✅" : "▫️"} {i.label}
                  </span>
                  <span className="muted">
                    {i.have} / {i.need}
                  </span>
                </div>
                <div className="bar-track thin">
                  <div className="bar-fill" style={{ width: `${i.pct * 100}%`, background: i.pct >= 1 ? "var(--accent)" : "var(--blue)" }} />
                </div>
              </div>
            ))}
            <button
              className="btn primary claim"
              disabled={!p.ready}
              onClick={() => {
                dispatch({ type: "promote" });
                setPromoted(true);
              }}
            >
              {p.ready ? `Accept promotion to ${p.next.letter} Rank` : "Requirements not met yet"}
            </button>
          </>
        )}
        {!p.next && <p className="hint">You have reached the highest rank. Legendary.</p>}
      </div>
    </Modal>
  );
}

export function StatusView() {
  const { state, dispatch, today } = useGame();
  const c = state.character;
  const [evalOpen, setEvalOpen] = useState(false);
  const levels = state.attributes.map((a) => {
    const l = attrLevel(c.attrs[a.id] ?? 0);
    return l.level + l.into / l.need;
  });
  const dailies = state.tasks.filter((t): t is Daily => t.kind === "daily");
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const rp = rankProgress(state);
  const rank = RANKS[c.rank];
  const titles = [
    ...RANKS.slice(0, c.rank + 1).map((r) => r.title),
    ...ACHIEVEMENTS.filter((a) => state.achievements[a.id]).map((a) => a.name),
  ];
  const s = state.stats;

  return (
    <div className="sheet">
      <section className="card rank-card" style={{ borderColor: rank.color + "66" }}>
        <h3 className="card-title">🎖️ Rank</h3>
        <div className="rank-big" style={{ color: rank.color }}>
          {rank.letter}
        </div>
        <div className="center muted">{rank.title}</div>
        {rp.next && (
          <>
            <div className="bar-track" style={{ margin: "12px 0 4px" }}>
              <div className="bar-fill" style={{ width: `${rp.score}%`, background: rank.color }} />
            </div>
            <div className="hint center">
              {rp.score}% toward {rp.next.letter} Rank
            </div>
          </>
        )}
        <button className={`btn ${rp.ready ? "primary pulse" : ""} claim`} onClick={() => setEvalOpen(true)}>
          {rp.ready ? "✨ Rank evaluation available" : "View evaluation"}
        </button>
        <div className="field" style={{ marginTop: 14 }}>
          <label>Displayed title</label>
          <select value={c.title} onChange={(e) => dispatch({ type: "updateCharacter", patch: { title: e.target.value } })}>
            {[...new Set(titles)].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">📊 Attribute Radar</h3>
        <div className="center">
          <RadarChart attributes={state.attributes} values={levels} />
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">⚔️ Attributes {c.statPoints > 0 && <span className="points-inline">✦ {c.statPoints} to spend</span>}</h3>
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
                  {c.statPoints > 0 && (
                    <button className="mini plus" title="Spend a stat point (+5 points)" onClick={() => dispatch({ type: "allocate", attrId: a.id })}>
                      +
                    </button>
                  )}
                </span>
              </div>
              <div className="bar-track thin">
                <div className="bar-fill" style={{ width: `${(l.into / l.need) * 100}%`, background: a.color }} />
              </div>
            </div>
          );
        })}
        <p className="hint">Each level-up grants 3 stat points; each point adds +5 to an attribute.</p>
      </section>

      <section className="card">
        <h3 className="card-title">🛠️ Skills</h3>
        {state.skills.map((k) => {
          const xp = c.skillXp[k.id] ?? 0;
          const l = skillLevel(xp);
          return (
            <div key={k.id} className="attr-row">
              <div className="attr-row-head">
                <span style={{ color: k.color }}>
                  {k.icon} {k.name}
                </span>
                <span className="muted">
                  Lv <b className="fg">{l.level}</b> · {l.into}/{l.need} XP
                </span>
              </div>
              <div className="bar-track thin">
                <div className="bar-fill" style={{ width: `${(l.into / l.need) * 100}%`, background: k.color }} />
              </div>
            </div>
          );
        })}
        {!state.skills.length && <p className="muted">No skills yet. Add them in Settings.</p>}
      </section>

      <section className="card">
        <h3 className="card-title">🏆 Records</h3>
        <div className="records">
          <Rec label="Level" value={c.level} sub={`${c.xp}/${xpToNext(c.level)} XP`} />
          <Rec label="Total XP" value={s.totalXp} />
          <Rec label="Tasks done" value={s.tasksCompleted} />
          <Rec label="Best streak" value={Math.max(0, ...dailies.map((d) => d.bestStreak))} />
          <Rec label="Battles won" value={s.battlesWon} />
          <Rec label="Bosses slain" value={s.bossesDefeated} />
          <Rec label="Daily Quests" value={s.dailyQuestsCleared} />
          <Rec label="Items crafted" value={s.itemsCrafted} />
          <Rec label="Faints" value={s.faints} />
        </div>
      </section>

      <section className="card span3">
        <h3 className="card-title">
          🏅 Achievements · {Object.keys(state.achievements).length}/{ACHIEVEMENTS.length}
        </h3>
        <div className="ach-grid">
          {ACHIEVEMENTS.map((a) => {
            const got = state.achievements[a.id];
            return (
              <div key={a.id} className={`ach ${got ? "got" : ""}`} title={got ? `Unlocked ${new Date(got).toLocaleDateString()}` : "Locked"}>
                <span className="ach-icon">{got ? a.icon : "🔒"}</span>
                <div>
                  <b>{a.name}</b>
                  <div className="hint">{a.desc}</div>
                </div>
              </div>
            );
          })}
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

      {evalOpen && <Evaluation onClose={() => setEvalOpen(false)} />}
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
