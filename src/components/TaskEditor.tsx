import { ask } from "../ask";
import { useMemo, useRef, useState } from "react";
import { useGame } from "../context";
import { DIFFICULTIES, presetReward, uid } from "../game";
import type { ChecklistItem, Daily, Difficulty, Priority, Schedule, Task } from "../types";
import { Modal, readImage } from "./ui";

const KIND_LABEL = { daily: "Daily", todo: "To-Do" } as const;

const CHARTS = [
  { type: "daily", icon: "▦", label: "Weeks", sub: "Grid of past weeks" },
  { type: "weekly", icon: "▭", label: "Days", sub: "Last two weeks" },
  { type: "monthly", icon: "🗓️", label: "Month", sub: "This month" },
] as const;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function Num({
  value,
  onChange,
  min = 0,
  max = 9999,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      className="num"
      value={value}
      min={min}
      max={max}
      onChange={(e) => {
        const n = Math.round(Number(e.target.value));
        onChange(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
      }}
    />
  );
}

function Checklist({ items, onChange }: { items: ChecklistItem[]; onChange: (i: ChecklistItem[]) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    onChange([...items, { id: uid(), text: text.trim(), done: false }]);
    setText("");
  };
  return (
    <div className="field">
      <label>Checklist</label>
      {items.map((it, i) => (
        <div key={it.id} className="check-edit">
          <input value={it.text} onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
          <button className="icon-btn" onClick={() => onChange(items.filter((_, j) => j !== i))} title="Remove">
            ✕
          </button>
        </div>
      ))}
      <div className="check-edit">
        <input
          placeholder="New checklist item…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
        />
        <button className="btn small" onClick={add}>
          Add
        </button>
      </div>
    </div>
  );
}

const SCHEDULES: { type: Schedule["type"]; icon: string; label: string; sub: string }[] = [
  { type: "daily", icon: "☀️", label: "Daily", sub: "Every day" },
  { type: "weekly", icon: "📅", label: "Weekly", sub: "Chosen weekdays" },
  { type: "monthly", icon: "🗓️", label: "Monthly", sub: "Chosen dates" },
  { type: "interval", icon: "⚙️", label: "Custom", sub: "Every N days" },
];

function ScheduleEditor({ t, patch, today }: { t: Daily; patch: (p: Partial<Daily>) => void; today: string }) {
  const s = t.schedule;
  const set = (type: Schedule["type"]) => {
    const next: Schedule =
      type === "daily"
        ? { type }
        : type === "weekly"
          ? { type, days: [1, 2, 3, 4, 5] }
          : type === "monthly"
            ? { type, dates: [Number(today.slice(8))] }
            : { type, every: 2, start: today };
    patch({ schedule: next });
  };
  const unlimited = t.target === 0;
  return (
    <div className="field">
      <label>{unlimited ? "Chart" : "Repeat"}</label>
      {unlimited ? (
        <div className="sched-grid">
          {CHARTS.map((x) => (
            <button key={x.type} className={`sched ${(t.chart ?? "daily") === x.type ? "on" : ""}`} onClick={() => patch({ chart: x.type })}>
              <span className="sched-icon">{x.icon}</span>
              <b>{x.label}</b>
              <small>{x.sub}</small>
            </button>
          ))}
        </div>
      ) : (
      <>
      <div className="sched-grid">
        {SCHEDULES.map((x) => (
          <button key={x.type} className={`sched ${s.type === x.type ? "on" : ""}`} onClick={() => set(x.type)}>
            <span className="sched-icon">{x.icon}</span>
            <b>{x.label}</b>
            <small>{x.sub}</small>
          </button>
        ))}
      </div>
      {s.type === "weekly" && (
        <div className="days">
          {WEEKDAYS.map((w, i) => {
            const on = s.days.includes(i);
            return (
              <button
                key={w}
                className={`day ${on ? "on" : ""}`}
                onClick={() => patch({ schedule: { type: "weekly", days: on ? s.days.filter((d) => d !== i) : [...s.days, i].sort() } })}
              >
                {w}
              </button>
            );
          })}
        </div>
      )}
      {s.type === "monthly" && (
        <div className="month-grid">
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
            const on = s.dates.includes(d);
            return (
              <button
                key={d}
                className={`day ${on ? "on" : ""}`}
                onClick={() =>
                  patch({ schedule: { type: "monthly", dates: on ? s.dates.filter((x) => x !== d) : [...s.dates, d].sort((a, b) => a - b) } })
                }
              >
                {d}
              </button>
            );
          })}
          <p className="hint">Dates past the end of a short month fall on its last day.</p>
        </div>
      )}
      {s.type === "interval" && (
        <div className="row gap" style={{ marginTop: 8 }}>
          <span>Every</span>
          <Num value={s.every} min={1} max={365} onChange={(every) => patch({ schedule: { ...s, every } })} />
          <span>days, starting</span>
          <input type="date" value={s.start} onChange={(e) => e.target.value && patch({ schedule: { ...s, start: e.target.value } })} />
        </div>
      )}
      </>
      )}
      <div className="row gap wrap" style={{ marginTop: 12 }}>
        <div className="row gap">
          <span className="muted">Times per {unlimited ? "day" : "due day"}</span>
          {!unlimited && <Num value={t.target} min={1} max={50} onChange={(target) => patch({ target })} />}
          <label className="row gap">
            <input type="checkbox" checked={unlimited} onChange={() => patch(unlimited ? { target: 1 } : { target: 0, schedule: { type: "daily" } })} />
            No limit
          </label>
        </div>
        <label className="row gap">
          <input type="checkbox" checked={!!t.negative} onChange={() => patch({ negative: !t.negative })} />
          Negative
        </label>
        <div className="row gap">
          <span className="muted">Working time</span>
          <input type="time" value={t.time ?? ""} onChange={(e) => patch({ time: e.target.value || null })} />
          {t.time && (
            <button className="icon-btn" onClick={() => patch({ time: null })} title="Clear">
              ✕
            </button>
          )}
        </div>
      </div>
      {t.negative ? (
        <p className="hint">Negative: each tap costs health{t.target > 0 && `, up to ${t.target}× a day`}. Skipping it never hurts.</p>
      ) : unlimited ? (
        <p className="hint">Tap as often as you like; every tap pays the reward. Skipping a day never hurts.</p>
      ) : (
        t.target > 1 && <p className="hint">Tap the card's counter {t.target}× to complete it. Rewards are paid on the last tap.</p>
      )}
    </div>
  );
}

export function TaskEditor({ task, isNew, onClose }: { task: Task; isNew: boolean; onClose: () => void }) {
  const { state, dispatch, today } = useGame();
  const [t, setT] = useState<Task>(() => structuredClone(task));
  const bgIn = useRef<HTMLInputElement>(null);
  const patch = (p: Partial<Task>) => setT((cur) => ({ ...cur, ...p }) as Task);
  const setGain = (key: "attrs" | "skills", id: string, n: number) =>
    setT((cur) => {
      const m = { ...cur.reward[key], [id]: n };
      if (!n) delete m[id];
      return { ...cur, reward: { ...cur.reward, [key]: m } } as Task;
    });
  const categories = useMemo(
    () => [...new Set(state.tasks.map((x) => x.category).filter(Boolean))].sort(),
    [state.tasks],
  );

  const applyDifficulty = (d: Difficulty) =>
    setT((cur) => {
      const next = { ...cur, difficulty: d, reward: { ...presetReward(d, cur.reward.attrs, cur.reward.skills), qp: cur.reward.qp } } as Task;
      if (next.kind !== "todo") next.hpPenalty = DIFFICULTIES[d].hp;
      return next;
    });

  const save = () => {
    if (!t.title.trim()) return;
    dispatch({ type: "saveTask", task: { ...t, title: t.title.trim(), category: t.category.trim() } });
    onClose();
  };
  const remove = async () => {
    if (!await ask(`Delete "${t.title || "this task"}"?`)) return;
    dispatch({ type: "deleteTask", id: t.id });
    onClose();
  };

  return (
    <Modal
      title={`${isNew ? "New" : "Edit"} ${KIND_LABEL[t.kind]}`}
      onClose={onClose}
      wide
      footer={
        <>
          {!isNew && (
            <button className="btn danger" onClick={remove}>
              Delete
            </button>
          )}
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={!t.title.trim()}>
            Save
          </button>
        </>
      }
    >
      <div className="editor-grid">
        <div>
          <div className="field">
            <label>Title</label>
            <input autoFocus value={t.title} onChange={(e) => patch({ title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && save()} />
          </div>
          <div className="field">
            <label>Description</label>
            <textarea rows={2} value={t.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </div>
          <div className="row gap top">
            <div className="field grow">
              <label>Category</label>
              <input list="cat-list" placeholder="e.g. Health, Work…" value={t.category} onChange={(e) => patch({ category: e.target.value })} />
              <datalist id="cat-list">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label>Card background</label>
              <div className="row gap">
                {t.bg && <img src={t.bg} className="bg-thumb" alt="" />}
                <button className="btn small" onClick={() => bgIn.current?.click()}>
                  {t.bg ? "Change" : "Upload"}
                </button>
                {t.bg && (
                  <button className="icon-btn" onClick={() => patch({ bg: null })} title="Remove">
                    ✕
                  </button>
                )}
              </div>
              <input
                ref={bgIn}
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) patch({ bg: await readImage(f, 640, 200) });
                }}
              />
            </div>
          </div>

          {t.kind === "daily" && <ScheduleEditor t={t} patch={patch as (p: Partial<Daily>) => void} today={today} />}

          {t.kind === "todo" && (
            <div className="row gap wrap">
              {(state.todoSections ?? []).length > 0 && (
                <div className="field">
                  <label>Section</label>
                  <select value={t.section ?? ""} onChange={(e) => patch({ section: e.target.value })}>
                    <option value="">No section</option>
                    {(state.todoSections ?? []).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Due date</label>
                <div className="row gap">
                  <input type="date" value={t.due ?? ""} onChange={(e) => patch({ due: e.target.value || null })} />
                  {t.due && (
                    <button className="icon-btn" onClick={() => patch({ due: null })} title="Clear">
                      ✕
                    </button>
                  )}
                </div>
              </div>
              <div className="field">
                <label>Priority</label>
                <div className="seg">
                  {(["low", "medium", "high"] as Priority[]).map((p) => (
                    <button key={p} className={t.priority === p ? "on" : ""} onClick={() => patch({ priority: p })}>
                      {p[0].toUpperCase() + p.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <Checklist items={t.checklist} onChange={(checklist) => patch({ checklist })} />
        </div>

        <div className="reward-panel">
          <div className="field">
            <label>Difficulty</label>
            <div className="seg">
              {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
                <button key={d} className={t.difficulty === d ? "on" : ""} onClick={() => applyDifficulty(d)}>
                  {DIFFICULTIES[d].label}
                </button>
              ))}
            </div>
            <p className="hint">Picks suggested rewards and loot chance. Fine-tune below.</p>
          </div>

          {!(t.kind === "daily" && t.negative) && (
            <>
              <h3 className="panel-title">Rewards</h3>
              <div className="reward-row">
                <span className="reward-label xp">⭐ Experience</span>
                <Num value={t.reward.xp} onChange={(xp) => patch({ reward: { ...t.reward, xp } })} />
              </div>
              <div className="reward-row">
                <span className="reward-label gold">💰 Gold</span>
                <Num value={t.reward.gold} onChange={(gold) => patch({ reward: { ...t.reward, gold } })} />
              </div>
              <div className="reward-row">
                <span className="reward-label qp">🧭 Quest Points</span>
                <Num value={t.reward.qp} onChange={(qp) => patch({ reward: { ...t.reward, qp } })} />
              </div>
              <h3 className="panel-title">Attribute points</h3>
              {state.attributes.map((a) => {
                const v = t.reward.attrs[a.id] ?? 0;
                return (
                  <div key={a.id} className={`reward-row ${v ? "" : "dim"}`}>
                    <button className="attr-toggle" style={{ color: a.color }} onClick={() => setGain("attrs", a.id, v ? 0 : DIFFICULTIES[t.difficulty].attr)}>
                      {a.icon} {a.name}
                    </button>
                    <Num value={v} onChange={(n) => setGain("attrs", a.id, n)} />
                  </div>
                );
              })}
              <h3 className="panel-title">Skill XP</h3>
              {state.skills.map((k) => {
                const v = t.reward.skills[k.id] ?? 0;
                return (
                  <div key={k.id} className={`reward-row ${v ? "" : "dim"}`}>
                    <button className="attr-toggle" style={{ color: k.color }} onClick={() => setGain("skills", k.id, v ? 0 : DIFFICULTIES[t.difficulty].skill)}>
                      {k.icon} {k.name}
                    </button>
                    <Num value={v} onChange={(n) => setGain("skills", k.id, n)} />
                  </div>
                );
              })}
              {!state.skills.length && <p className="hint">No skills yet. Add some in Settings.</p>}
            </>
          )}

          {t.kind === "daily" && (t.negative || t.target > 0) && (
            <>
              <h3 className="panel-title">Penalty</h3>
              <div className="reward-row">
                <span className="reward-label hp">❤️ Health lost {t.negative ? "per tap" : "if missed"}</span>
                <Num value={t.hpPenalty} onChange={(hpPenalty) => patch({ hpPenalty })} />
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
