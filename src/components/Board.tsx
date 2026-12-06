import { useState, type CSSProperties, type ReactNode } from "react";
import { useGame } from "../context";
import { BOSSES } from "../data/world";
import { daysBetween, isDueOn, newShopItem, newTask, questComplete, questProgress, questReward, scheduleLabel, streakBonus } from "../game";
import type { ChecklistItem, Daily, Habit, ShopItem, Task, TaskKind, Todo } from "../types";
import { ShopEditor } from "./ShopEditor";
import { TaskEditor } from "./TaskEditor";
import { RewardChips } from "./ui";

type Editing = { task: Task; isNew: boolean } | null;
type EditingShop = { item: ShopItem; isNew: boolean } | null;

function Column({
  icon,
  title,
  count,
  tabs,
  children,
  onQuickAdd,
  onAdd,
  addLabel,
  footer,
}: {
  icon: string;
  title: string;
  count: number;
  tabs?: ReactNode;
  children: ReactNode;
  onQuickAdd: (title: string) => void;
  onAdd: () => void;
  addLabel: string;
  footer?: ReactNode;
}) {
  const [text, setText] = useState("");
  return (
    <section className="column">
      <div className="col-head">
        <h2>
          <span className="col-icon">{icon}</span> {title} <span className="count">{count}</span>
        </h2>
        <button className="icon-btn" onClick={onAdd} title={`New ${addLabel} (full editor)`}>
          ＋
        </button>
      </div>
      {tabs}
      <input
        className="quick-add"
        placeholder={`Add a ${addLabel}… (Enter)`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && text.trim()) {
            onQuickAdd(text.trim());
            setText("");
          }
        }}
      />
      <div className="col-list">{children}</div>
      {footer}
    </section>
  );
}

function Tabs<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="tabs-mini">
      {options.map(([v, label]) => (
        <button key={v} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Checks({ task }: { task: Daily | Todo }) {
  const { dispatch } = useGame();
  if (!task.checklist.length) return null;
  return (
    <ul className="checklist" onClick={(e) => e.stopPropagation()}>
      {task.checklist.map((i: ChecklistItem) => (
        <li key={i.id} className={i.done ? "done" : ""}>
          <label>
            <input type="checkbox" checked={i.done} onChange={() => dispatch({ type: "toggleCheck", taskId: task.id, itemId: i.id })} />
            <span>{i.text}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

const bgStyle = (t: Task): CSSProperties | undefined =>
  t.bg ? { backgroundImage: `linear-gradient(90deg, rgba(30,32,38,.97) 30%, rgba(30,32,38,.72)), url(${t.bg})` } : undefined;

function Cat({ t }: { t: Task }) {
  return t.category ? <span className="chip cat">{t.category}</span> : null;
}

function HabitCard({ t, onEdit }: { t: Habit; onEdit: () => void }) {
  const { state, dispatch, today } = useGame();
  const d = t.log[today] ?? { up: 0, down: 0 };
  return (
    <div className="task habit" style={bgStyle(t)}>
      {t.up ? (
        <button className="hbtn up" onClick={() => dispatch({ type: "habit", id: t.id, dir: "up" })} title="Did it!">
          ＋
        </button>
      ) : (
        <div className="hbtn off" />
      )}
      <div className="task-body" onClick={onEdit}>
        <div className="task-title">{t.title}</div>
        {t.notes && <div className="task-notes">{t.notes}</div>}
        <div className="task-meta">
          <Cat t={t} />
          {t.up && <RewardChips reward={t.reward} attributes={state.attributes} skills={state.skills} />}
          {t.down && <span className="chip hp">−{t.hpPenalty} HP</span>}
          {(d.up > 0 || d.down > 0) && (
            <span className="tally">
              today {t.up && <b className="good">+{d.up}</b>} {t.down && <b className="bad">−{d.down}</b>}
            </span>
          )}
        </div>
      </div>
      {t.down ? (
        <button className="hbtn down" onClick={() => dispatch({ type: "habit", id: t.id, dir: "down" })} title="Slipped">
          −
        </button>
      ) : (
        <div className="hbtn off" />
      )}
    </div>
  );
}

function DailyCard({ t, onEdit }: { t: Daily; onEdit: () => void }) {
  const { state, dispatch, today } = useGame();
  const done = t.completedOn === today;
  const due = isDueOn(t, today);
  const bonus = Math.round(streakBonus(t.streak) * 100);
  const progress = done ? t.target : t.progressOn === today ? t.progress : 0;
  return (
    <div className={`task daily ${done ? "is-done" : ""} ${due ? "" : "not-due"}`} style={bgStyle(t)}>
      {t.target > 1 ? (
        <div className="counter">
          <button className={`check ${done ? "on" : ""}`} onClick={() => dispatch({ type: "dailyStep", id: t.id, delta: 1 })} title="+1">
            {done ? "✓" : `${progress}`}
          </button>
          <span className="counter-of">/{t.target}</span>
          {progress > 0 && (
            <button className="counter-undo" onClick={() => dispatch({ type: "dailyStep", id: t.id, delta: -1 })} title="−1">
              −
            </button>
          )}
        </div>
      ) : (
        <button className={`check ${done ? "on" : ""}`} onClick={() => dispatch({ type: "toggleDaily", id: t.id })}>
          {done ? "✓" : ""}
        </button>
      )}
      <div className="task-body" onClick={onEdit}>
        <div className="task-title">
          {t.time && <span className="time">{t.time}</span>} {t.title}
        </div>
        {t.notes && <div className="task-notes">{t.notes}</div>}
        <Checks task={t} />
        <div className="task-meta">
          <Cat t={t} />
          <RewardChips reward={t.reward} attributes={state.attributes} skills={state.skills} />
          {!due && <span className="chip muted">not due · {scheduleLabel(t)}</span>}
          {t.streak > 0 && (
            <span className="streak" title={`Streak bonus: +${bonus}% XP & gold`}>
              🔥 {t.streak}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function TodoCard({ t, onEdit }: { t: Todo; onEdit: () => void }) {
  const { state, dispatch, today } = useGame();
  const overdue = !t.done && t.due && t.due < today;
  const dueLabel = t.due
    ? (() => {
        const d = daysBetween(today, t.due);
        if (d === 0) return "due today";
        if (d === 1) return "due tomorrow";
        if (d < 0) return `${-d}d overdue`;
        return `due in ${d}d`;
      })()
    : null;
  const doneCount = t.checklist.filter((i) => i.done).length;
  return (
    <div className={`task todo ${t.done ? "is-done" : ""}`} style={bgStyle(t)}>
      <button className={`check ${t.done ? "on" : ""}`} onClick={() => dispatch({ type: "toggleTodo", id: t.id })}>
        {t.done ? "✓" : ""}
      </button>
      <div className="task-body" onClick={onEdit}>
        <div className="task-title">{t.title}</div>
        {t.notes && <div className="task-notes">{t.notes}</div>}
        {!t.done && <Checks task={t} />}
        <div className="task-meta">
          <Cat t={t} />
          <RewardChips reward={t.reward} attributes={state.attributes} skills={state.skills} />
          <span className={`chip prio-${t.priority}`}>{t.priority}</span>
          {dueLabel && !t.done && <span className={`chip ${overdue ? "hp" : "muted"}`}>{dueLabel}</span>}
          {t.checklist.length > 0 && (
            <span className="chip muted">
              ☑ {doneCount}/{t.checklist.length}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function ShopCard({ r, onEdit }: { r: ShopItem; onEdit: () => void }) {
  const { state, dispatch } = useGame();
  const afford = state.character.gold >= r.cost;
  return (
    <div className="task shop">
      <div className="shop-icon">{r.icon}</div>
      <div className="task-body" onClick={onEdit}>
        <div className="task-title">{r.title}</div>
        {r.notes && <div className="task-notes">{r.notes}</div>}
        {r.timesBought > 0 && <div className="task-notes">claimed {r.timesBought}×</div>}
      </div>
      <button className={`buy ${afford ? "" : "cant"}`} onClick={() => dispatch({ type: "buy", id: r.id })}>
        💰 {r.cost}
      </button>
    </div>
  );
}

/** Today's Daily Quest: clear every objective before the day ends, or suffer the penalty. */
function DailyQuestPanel() {
  const { state, dispatch } = useGame();
  if (!state.settings.dailyQuestEnabled || !state.dailyQuest.objectives.length) return null;
  const dq = state.dailyQuest;
  const complete = questComplete(state);
  const rw = questReward(state);
  return (
    <section className={`dq ${dq.today.claimed ? "cleared" : ""} ${state.penalty ? "penalized" : ""}`}>
      <div className="dq-head">
        <div>
          <h2>📜 Daily Quest</h2>
          <p className="hint">
            {dq.today.claimed
              ? "Cleared. Come back tomorrow."
              : state.penalty
                ? "⛓️ Penalty active: clear this quest to lift it."
                : "Clear every objective before the day ends. Failing costs 10 HP and halves rewards until the next one is cleared."}
          </p>
        </div>
        <div className="dq-reward">
          Reward: <b className="xp-t">+{rw.xp} XP</b> · <b className="gold-t">+{rw.gold}g</b> · +{rw.energy}⚡ · +1 ✦
        </div>
      </div>
      <div className="dq-list">
        {dq.objectives.map((o) => {
          const v = Math.min(o.target, questProgress(state, o));
          const ok = v >= o.target;
          return (
            <div key={o.id} className={`dq-obj ${ok ? "ok" : ""}`}>
              <div className="dq-obj-head">
                <span>
                  {ok ? "✅" : "▫️"} {o.title}
                </span>
                <span className="dq-num">
                  {o.metric === "manual" && !dq.today.claimed && (
                    <>
                      <button className="mini" onClick={() => dispatch({ type: "questStep", objectiveId: o.id, delta: -1 })}>
                        −
                      </button>
                      <button className="mini" onClick={() => dispatch({ type: "questStep", objectiveId: o.id, delta: 1 })}>
                        +
                      </button>
                    </>
                  )}
                  {v}/{o.target}
                </span>
              </div>
              <div className="bar-track thin">
                <div className="bar-fill" style={{ width: `${(v / o.target) * 100}%`, background: ok ? "var(--accent)" : "var(--blue)" }} />
              </div>
            </div>
          );
        })}
      </div>
      {complete && !dq.today.claimed && (
        <button className="btn primary claim" onClick={() => dispatch({ type: "claimQuest" })}>
          Claim reward
        </button>
      )}
    </section>
  );
}

function BossBanner() {
  const { state } = useGame();
  if (!state.boss) return null;
  const b = BOSSES.find((x) => x.id === state.boss!.bossId);
  if (!b) return null;
  return (
    <section className="boss-banner">
      <span className="boss-emoji">{b.emoji}</span>
      <div className="grow">
        <div className="row gap">
          <b>{b.name}</b>
          <span className="muted">· finishing tasks strikes it · each missed daily lets it hit you for {b.rage} HP</span>
        </div>
        <div className="bar-track">
          <div className="bar-fill" style={{ width: `${(state.boss.hp / b.hp) * 100}%`, background: "var(--hp)" }} />
        </div>
      </div>
      <span className="bar-num">
        {state.boss.hp} / {b.hp}
      </span>
    </section>
  );
}

const PRIO = { high: 0, medium: 1, low: 2 } as const;

export function Board() {
  const { state, dispatch, today } = useGame();
  const [editing, setEditing] = useState<Editing>(null);
  const [editingShop, setEditingShop] = useState<EditingShop>(null);
  const [dailyTab, setDailyTab] = useState<"due" | "all">("due");
  const [todoTab, setTodoTab] = useState<"active" | "done">("active");
  const [cat, setCat] = useState<string>("");

  const categories = [...new Set(state.tasks.map((t) => t.category).filter(Boolean))].sort();
  const inCat = (t: Task) => !cat || t.category === cat;
  const habits = state.tasks.filter((t): t is Habit => t.kind === "habit" && inCat(t));
  const dailies = state.tasks.filter((t): t is Daily => t.kind === "daily" && inCat(t));
  const todos = state.tasks.filter((t): t is Todo => t.kind === "todo" && inCat(t));

  const shownDailies = dailies
    .filter((t) => dailyTab === "all" || isDueOn(t, today) || t.completedOn === today)
    .sort(
      (a, b) =>
        Number(a.completedOn === today) - Number(b.completedOn === today) ||
        (a.time ?? "99").localeCompare(b.time ?? "99"),
    );
  const dueCount = dailies.filter((t) => isDueOn(t, today) && t.completedOn !== today).length;

  const shownTodos =
    todoTab === "active"
      ? todos
          .filter((t) => !t.done)
          .sort(
            (a, b) =>
              (a.due ?? "9999").localeCompare(b.due ?? "9999") || PRIO[a.priority] - PRIO[b.priority] || a.createdAt - b.createdAt,
          )
      : todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));

  const quick = (kind: TaskKind) => (title: string) => dispatch({ type: "saveTask", task: { ...newTask(kind, title), category: cat } });
  const open = (kind: TaskKind) => () => setEditing({ task: { ...newTask(kind, ""), category: cat }, isNew: true });
  const edit = (task: Task) => () => setEditing({ task, isNew: false });

  return (
    <>
      <div className="board-top">
        <DailyQuestPanel />
        <BossBanner />
      </div>
      {categories.length > 0 && (
        <div className="cat-filter">
          <button className={!cat ? "on" : ""} onClick={() => setCat("")}>
            All
          </button>
          {categories.map((c) => (
            <button key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
      <div className="board">
        <Column icon="🔁" title="Habits" count={habits.length} addLabel="habit" onQuickAdd={quick("habit")} onAdd={open("habit")}>
          {habits.map((t) => (
            <HabitCard key={t.id} t={t} onEdit={edit(t)} />
          ))}
          {!habits.length && <Empty text="Counters with no schedule. Tap + every time you do something good, − when you slip." />}
        </Column>

        <Column
          icon="📅"
          title="Dailies"
          count={dueCount}
          addLabel="daily"
          onQuickAdd={quick("daily")}
          onAdd={open("daily")}
          tabs={<Tabs value={dailyTab} onChange={setDailyTab} options={[["due", "Due today"], ["all", "All"]]} />}
        >
          {shownDailies.map((t) => (
            <DailyCard key={t.id} t={t} onEdit={edit(t)} />
          ))}
          {!shownDailies.length && <Empty text={dailies.length ? "Nothing due today. Enjoy it!" : "Recurring tasks: daily, weekly, monthly or every N days."} />}
        </Column>

        <Column
          icon="📝"
          title="To-Dos"
          count={todos.filter((t) => !t.done).length}
          addLabel="to-do"
          onQuickAdd={quick("todo")}
          onAdd={open("todo")}
          tabs={<Tabs value={todoTab} onChange={setTodoTab} options={[["active", "Active"], ["done", "Completed"]]} />}
          footer={
            todoTab === "done" && shownTodos.length > 0 ? (
              <button className="btn ghost small clear" onClick={() => confirm("Remove all completed to-dos?") && dispatch({ type: "clearDoneTodos" })}>
                Clear completed
              </button>
            ) : undefined
          }
        >
          {shownTodos.map((t) => (
            <TodoCard key={t.id} t={t} onEdit={edit(t)} />
          ))}
          {!shownTodos.length && <Empty text={todoTab === "active" ? "All clear. Add a quest!" : "Nothing completed yet."} />}
        </Column>

        <Column
          icon="🎁"
          title="Rewards"
          count={state.shop.length}
          addLabel="reward"
          onQuickAdd={(title) => dispatch({ type: "saveShopItem", item: { ...newShopItem(), title } })}
          onAdd={() => setEditingShop({ item: newShopItem(), isNew: true })}
        >
          <div className="purse">
            💰 <b>{state.character.gold}</b> gold to spend on real-life treats
          </div>
          {state.shop.map((r) => (
            <ShopCard key={r.id} r={r} onEdit={() => setEditingShop({ item: r, isNew: false })} />
          ))}
          {!state.shop.length && <Empty text="Treat yourself. Add real-life rewards to spend your gold on." />}
        </Column>
      </div>

      {editing && <TaskEditor task={editing.task} isNew={editing.isNew} onClose={() => setEditing(null)} />}
      {editingShop && <ShopEditor item={editingShop.item} isNew={editingShop.isNew} onClose={() => setEditingShop(null)} />}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}
