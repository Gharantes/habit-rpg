import { useState } from "react";
import { useGame } from "../context";
import { DIFFICULTIES, presetReward, uid } from "../game";
import type { ChecklistItem, Difficulty, Priority, Task } from "../types";
import { Modal } from "./ui";

const KIND_LABEL = { habit: "Habit", daily: "Daily", todo: "To-Do" } as const;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Num({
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
          <input
            value={it.text}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
          />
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

export function TaskEditor({ task, isNew, onClose }: { task: Task; isNew: boolean; onClose: () => void }) {
  const { state, dispatch, today } = useGame();
  const [t, setT] = useState<Task>(() => structuredClone(task));
  const patch = (p: Partial<Task>) => setT((cur) => ({ ...cur, ...p }) as Task);
  const setAttr = (id: string, n: number) =>
    setT((cur) => {
      const attrs = { ...cur.reward.attrs, [id]: n };
      if (!n) delete attrs[id];
      return { ...cur, reward: { ...cur.reward, attrs } } as Task;
    });

  const applyDifficulty = (d: Difficulty) =>
    setT((cur) => {
      const next = { ...cur, difficulty: d, reward: presetReward(d, cur.reward.attrs) } as Task;
      if (next.kind !== "todo") next.hpPenalty = DIFFICULTIES[d].hp;
      return next;
    });

  const save = () => {
    if (!t.title.trim()) return;
    dispatch({ type: "saveTask", task: { ...t, title: t.title.trim() } });
    onClose();
  };
  const remove = () => {
    if (!confirm(`Delete "${t.title || "this task"}"?`)) return;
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
            <input
              autoFocus
              value={t.title}
              onChange={(e) => patch({ title: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && save()}
            />
          </div>
          <div className="field">
            <label>Notes</label>
            <textarea rows={3} value={t.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </div>

          {t.kind === "habit" && (
            <div className="field">
              <label>Direction</label>
              <div className="seg">
                <button className={t.up ? "on" : ""} onClick={() => patch({ up: !t.up })}>
                  ＋ Positive
                </button>
                <button className={t.down ? "on bad" : ""} onClick={() => patch({ down: !t.down })}>
                  − Negative
                </button>
              </div>
              <p className="hint">
                Positive taps grant the rewards. Negative taps cost health. A habit can be both, e.g. “Ate
                healthy / ate junk”.
              </p>
            </div>
          )}

          {t.kind === "daily" && (
            <div className="field">
              <label>Repeats</label>
              <div className="seg">
                <button
                  className={t.schedule.type === "weekly" ? "on" : ""}
                  onClick={() => patch({ schedule: { type: "weekly", days: [0, 1, 2, 3, 4, 5, 6] } })}
                >
                  On weekdays
                </button>
                <button
                  className={t.schedule.type === "interval" ? "on" : ""}
                  onClick={() => patch({ schedule: { type: "interval", every: 2, start: today } })}
                >
                  Every N days
                </button>
              </div>
              {t.schedule.type === "weekly" ? (
                <div className="days">
                  {WEEKDAYS.map((w, i) => {
                    const sch = t.schedule as { type: "weekly"; days: number[] };
                    const on = sch.days.includes(i);
                    return (
                      <button
                        key={w}
                        className={`day ${on ? "on" : ""}`}
                        onClick={() =>
                          patch({
                            schedule: {
                              type: "weekly",
                              days: on ? sch.days.filter((d) => d !== i) : [...sch.days, i].sort(),
                            },
                          })
                        }
                      >
                        {w}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="row gap">
                  <span>Every</span>
                  <Num
                    value={t.schedule.every}
                    min={1}
                    max={365}
                    onChange={(every) => patch({ schedule: { ...(t.schedule as { type: "interval"; every: number; start: string }), every } })}
                  />
                  <span>days, starting</span>
                  <input
                    type="date"
                    value={t.schedule.start}
                    onChange={(e) =>
                      e.target.value &&
                      patch({ schedule: { ...(t.schedule as { type: "interval"; every: number; start: string }), start: e.target.value } })
                    }
                  />
                </div>
              )}
            </div>
          )}

          {t.kind === "todo" && (
            <div className="row gap wrap">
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

          {t.kind !== "habit" && (
            <Checklist items={t.checklist} onChange={(checklist) => patch({ checklist })} />
          )}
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
            <p className="hint">Picking a difficulty fills in suggested rewards. You can fine-tune them below.</p>
          </div>

          {(t.kind !== "habit" || t.up) && (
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
              <h3 className="panel-title">Attribute gains</h3>
              {state.attributes.map((a) => {
                const v = t.reward.attrs[a.id] ?? 0;
                return (
                  <div key={a.id} className={`reward-row ${v ? "" : "dim"}`}>
                    <button
                      className="attr-toggle"
                      style={{ color: a.color }}
                      onClick={() => setAttr(a.id, v ? 0 : DIFFICULTIES[t.difficulty].attr)}
                      title={v ? "Remove" : "Add"}
                    >
                      {a.icon} {a.name}
                    </button>
                    <Num value={v} onChange={(n) => setAttr(a.id, n)} />
                  </div>
                );
              })}
              {state.attributes.length === 0 && <p className="hint">No attributes. Add some in Settings.</p>}
            </>
          )}

          {t.kind !== "todo" && (t.kind === "daily" || t.down) && (
            <>
              <h3 className="panel-title">Penalty</h3>
              <div className="reward-row">
                <span className="reward-label hp">❤️ Health lost {t.kind === "daily" ? "if missed" : "per tap"}</span>
                <Num value={t.hpPenalty} onChange={(hpPenalty) => patch({ hpPenalty })} />
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
