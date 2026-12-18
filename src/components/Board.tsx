import { useState, type CSSProperties, type ReactNode } from "react";
import { useGame } from "../context";
import { BOSSES } from "../data/world";
import { addDays, isDueOn, newShopItem, newTask, parseKey, scheduleLabel, streakBonus } from "../game";
import type { ChecklistItem, Daily, Habit, ShopItem, Task, TaskKind, Todo } from "../types";
import { ShopEditor } from "./ShopEditor";
import { TaskEditor } from "./TaskEditor";
import { TodoList } from "./TodoList";
import { Crafting, Market } from "./HeroView";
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
  plain,
  flat,
}: {
  plain?: boolean;
  /** keeps the header and quick-add but drops the card background */
  flat?: boolean;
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
  if (plain)
    return (
      <section className="column plain">
        <div className="plain-head">
          {tabs}
          <button className="icon-btn" onClick={onAdd} title={`New ${addLabel}`}>
            ＋
          </button>
        </div>
        <div className="col-list">{children}</div>
        {footer}
      </section>
    );
  return (
    <section className={flat ? "column flat" : "column"}>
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

const WD = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** History chart: every-day → week grid (past weeks + next week), weekly → labelled day strip, monthly → this month's calendar. */
function DailyChart({ t }: { t: Daily }) {
  const { state, today } = useGame();
  const type = t.schedule.type;
  if (type === "interval") return null;
  const color = state.attributes.find((a) => t.reward.attrs[a.id] > 0)?.color ?? "var(--accent)";
  const done = new Set(t.history);
  const cell = (k: string) => (
    <i
      key={k}
      title={k}
      className={`hc ${done.has(k) ? "done" : k > today ? "future" : isDueOn(t, k) ? "missed" : "off"} ${k === today ? "today" : ""}`}
    />
  );
  const style = { "--c": color } as CSSProperties;

  if (type === "daily") {
    const weeks = 18; // ~4 months back (history keeps 120 days) + this week + next week
    const end = addDays(today, 13 - parseKey(today).getDay()); // Saturday of next week
    const start = addDays(end, -(weeks * 7 - 1));
    return (
      <div className="hchart grid" style={{ ...style, gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
        {Array.from({ length: weeks * 7 }, (_, i) => cell(addDays(start, i)))}
      </div>
    );
  }
  if (type === "weekly") {
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
    return (
      <div className="hchart strip" style={style}>
        {days.map((k) => (
          <span key={"l" + k} className="hl">{WD[parseKey(k).getDay()]}</span>
        ))}
        {days.map(cell)}
      </div>
    );
  }
  const first = parseKey(today.slice(0, 8) + "01");
  const len = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return (
    <div className="hchart month" style={style}>
      <div className="hm-label">{first.toLocaleDateString(undefined, { month: "short", year: "numeric" })}</div>
      <div className="hm-grid">
        {Array.from({ length: first.getDay() }, (_, i) => <span key={"p" + i} />)}
        {Array.from({ length: len }, (_, i) => cell(today.slice(0, 8) + String(i + 1).padStart(2, "0")))}
      </div>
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
          <button className={`check ${done ? "on" : ""}`} onClick={() => dispatch(done ? { type: "toggleDaily", id: t.id } : { type: "dailyStep", id: t.id, delta: 1 })} title={done ? "Mark unfinished" : "+1"}>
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
        <DailyChart t={t} />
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

export type BoardPage = "habits" | "dailies" | "todos" | "rewards";

export function Board({ page }: { page: BoardPage }) {
  const { state, dispatch, today } = useGame();
  const [editing, setEditing] = useState<Editing>(null);
  const [editingShop, setEditingShop] = useState<EditingShop>(null);
  const [todoTab, setTodoTab] = useState<"active" | "done">("active");
  const [shopTab, setShopTab] = useState<"rewards" | "market" | "crafting">("rewards");
  const [catSel, setCat] = useState<string>("");
  const cat = page === "dailies" ? "" : catSel; // dailies has no category filter

  const categories = [...new Set(state.tasks.map((t) => t.category).filter(Boolean))].sort();
  const inCat = (t: Task) => !cat || t.category === cat;
  const habits = state.tasks.filter((t): t is Habit => t.kind === "habit" && inCat(t));
  const dailies = state.tasks.filter((t): t is Daily => t.kind === "daily" && inCat(t));
  const todos = state.tasks.filter((t): t is Todo => t.kind === "todo" && inCat(t));

  const shownDailies = dailies
    .filter((t) => isDueOn(t, today) || t.completedOn === today)
    .sort(
      (a, b) =>
        Number(a.completedOn === today) - Number(b.completedOn === today) ||
        (a.time ?? "99").localeCompare(b.time ?? "99"),
    );
  const dueCount = dailies.filter((t) => isDueOn(t, today) && t.completedOn !== today).length;

  const quick = (kind: TaskKind) => (title: string) => dispatch({ type: "saveTask", task: { ...newTask(kind, title), category: cat } });
  const open = (kind: TaskKind) => () => setEditing({ task: { ...newTask(kind, ""), category: cat }, isNew: true });
  const edit = (task: Task) => () => setEditing({ task, isNew: false });

  return (
    <>
      {page !== "rewards" && (
        <div className="board-top">
          <BossBanner />
        </div>
      )}
      {page === "habits" && categories.length > 0 && (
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
      {page === "rewards" && (
        <div className="shop-tabs">
          <Tabs value={shopTab} onChange={setShopTab} options={[["rewards", "🎁 Rewards"], ["market", "🏪 Daily Market"], ["crafting", "⚒️ Crafting"]]} />
        </div>
      )}
      <div className="board single">
        {page === "rewards" && shopTab === "market" && <div>
            <Market />
          </div>}
        {page === "rewards" && shopTab === "crafting" && <Crafting />}
        {page === "habits" && (
          <Column icon="🔁" title="Habits" count={habits.length} addLabel="habit" flat onQuickAdd={quick("habit")} onAdd={open("habit")}>
            {habits.map((t) => (
              <HabitCard key={t.id} t={t} onEdit={edit(t)} />
            ))}
            {!habits.length && <Empty text="Counters with no schedule. Tap + every time you do something good, − when you slip." />}
          </Column>
        )}

        {page === "dailies" && (
          <Column
            icon="📅"
            title="Dailies"
            count={dueCount}
            addLabel="daily"
            flat
            onQuickAdd={quick("daily")}
            onAdd={open("daily")}
          >
            {shownDailies.map((t) => (
              <DailyCard key={t.id} t={t} onEdit={edit(t)} />
            ))}
            {!shownDailies.length && <Empty text={dailies.length ? "Nothing due today. Enjoy it!" : "Recurring tasks: daily, weekly, monthly or every N days."} />}
          </Column>
        )}

        {page === "todos" && (
          <Column
            icon="📝"
            title="To-Dos"
            plain
            count={todos.filter((t) => !t.done).length}
            addLabel="to-do"
            onQuickAdd={quick("todo")}
            onAdd={open("todo")}
            tabs={
              <div className="todo-tabs">
                <Tabs value={todoTab} onChange={setTodoTab} options={[["active", "Active"], ["done", "Completed"]]} />
              </div>
            }
          >
            {/* wide screens show both panes side by side; narrow ones show the selected tab */}
            <div className={`todo-split show-${todoTab}`}>
              {(["active", "done"] as const).map((tab) => (
                <div key={tab} className={`todo-pane ${tab}`}>
                  <h3 className="todo-pane-title">
                    {tab === "active" ? "Active" : "Completed"}{" "}
                    <span className="tsec-count">{todos.filter((t) => t.done === (tab === "done")).length}</span>
                    {tab === "active" && (
                      <button className="tadd pane-new" onClick={open("todo")} title="New to-do (full editor)">
                        ＋ New to-do
                      </button>
                    )}
                  </h3>
                  <TodoList
                    tab={tab}
                    onEdit={(t) => setEditing({ task: t, isNew: false })}
                    onNew={(section, title) => setEditing({ task: { ...(newTask("todo", title) as Todo), section }, isNew: true })}
                  />
                </div>
              ))}
            </div>
          </Column>
        )}

        {page === "rewards" && shopTab === "rewards" && (
          <Column
            icon="🎁"
            title="Rewards"
            flat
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
        )}
      </div>

      {editing && <TaskEditor task={editing.task} isNew={editing.isNew} onClose={() => setEditing(null)} />}
      {editingShop && <ShopEditor item={editingShop.item} isNew={editingShop.isNew} onClose={() => setEditingShop(null)} />}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}
