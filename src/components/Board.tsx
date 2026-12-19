import { useState, type CSSProperties, type ReactNode } from "react";
import { useGame } from "../context";
import { BOSSES } from "../data/world";
import { addDays, gameToday, isDueOn, newTask, parseKey, perClick, scheduleLabel, streakBonus } from "../game";
import type { ChecklistItem, Daily, ShopItem, Task, TaskKind, Todo } from "../types";
import { TaskEditor } from "./TaskEditor";
import { TodoList } from "./TodoList";
import { Crafting, MaterialBag, Market } from "./HeroView";
import { Modal, RewardChips } from "./ui";

type Editing = { task: Task; isNew: boolean } | null;

export type Place = "consumables" | "equipment" | "rewards" | "forge";
// Art per place lives in public/places/<place>.jpg (the map itself uses market.jpg); a missing file leaves the plain gradient.
const placeArt = (p: Place | null) => `url(/places/${p ?? "market"}.jpg), linear-gradient(135deg, #2a2620, #16171b)`;
const PLACES: [Place, string, string, string][] = [
  ["consumables", "🧪", "Apothecary", "Potions and tonics"],
  ["equipment", "⚔️", "Armory", "Weapons and armor"],
  ["rewards", "🎁", "Reward Store", "Your real-life treats"],
  ["forge", "⚒️", "Forge", "Materials and crafting"],
];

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
  actions,
}: {
  plain?: boolean;
  /** keeps the header and quick-add but drops the card background */
  flat?: boolean;
  icon: string;
  title: string;
  count: number;
  tabs?: ReactNode;
  children: ReactNode;
  /** both left out: a read-only column with no add controls */
  onQuickAdd?: (title: string) => void;
  onAdd?: () => void;
  addLabel?: string;
  footer?: ReactNode;
  /** extra buttons in the header, before ＋ */
  actions?: ReactNode;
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
        <div className="row gap">
          {actions}
          {onAdd && (
            <button className="icon-btn" onClick={onAdd} title={`New ${addLabel} (full editor)`}>
              ＋
            </button>
          )}
        </div>
      </div>
      {tabs}
      {onQuickAdd && <input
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
      />}
      <div className="col-list">{children}</div>
      {footer}
    </section>
  );
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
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

/** No-limit or negative daily: every click pays (or costs HP); no ring, no streak. */
function ClickCard({ t, onEdit }: { t: Daily; onEdit: () => void }) {
  const { state, dispatch, today } = useGame();
  const n = t.counts[today] ?? 0;
  const step = (delta: 1 | -1) => dispatch({ type: "dailyStep", id: t.id, delta });
  return (
    <div className={`task habit ${t.target && n >= t.target ? "is-done" : ""}`} style={bgStyle(t)}>
      <button className={`hbtn ${t.negative ? "down" : "up"}`} onClick={() => step(1)} title={t.negative ? "Slipped" : "Did it!"}>
        {t.negative ? "−" : "＋"}
      </button>
      <div className="task-body" onClick={onEdit}>
        <div className="task-title">{t.title}</div>
        {t.notes && <div className="task-notes">{t.notes}</div>}
        <Checks task={t} />
        <div className="task-meta">
          <Cat t={t} />
          {t.negative ? <span className="chip hp">−{t.hpPenalty} HP</span> : <RewardChips reward={t.reward} attributes={state.attributes} skills={state.skills} />}
          {n > 0 && (
            <span className="tally">
              today <b className={t.negative ? "bad" : "good"}>×{n}{t.target > 0 && `/${t.target}`}</b>{" "}
              <button
                className="counter-undo"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                title="Undo one"
              >
                ↶
              </button>
            </span>
          )}
        </div>
        <DailyChart t={t} />
      </div>
    </div>
  );
}

const WD = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** History chart: every-day → week grid (past weeks + next week), weekly → labelled day strip, monthly → this month's calendar.
 *  Per-click dailies pick their chart (`t.chart`) and shade each day by its click count. */
function DailyChart({ t }: { t: Daily }) {
  const { state, today } = useGame();
  const pc = perClick(t);
  const type = pc ? (t.chart ?? "daily") : t.schedule.type;
  if (type === "interval") return null;
  const color = t.negative ? "var(--hp)" : (state.attributes.find((a) => t.reward.attrs[a.id] > 0)?.color ?? "var(--accent)");
  const done = new Set(t.history);
  const most = Math.max(1, ...Object.values(t.counts));
  const cell = (k: string) => {
    const n = pc ? (t.counts[k] ?? 0) : 0;
    const cls = pc ? (n > 0 ? "done" : k > today ? "future" : "off") : done.has(k) ? "done" : k > today ? "future" : isDueOn(t, k) ? "missed" : "off";
    return (
      <i
        key={k}
        title={pc && n ? `${k}: ×${n}` : k}
        className={`hc ${cls} ${k === today ? "today" : ""}`}
        style={n ? { opacity: 0.35 + (0.65 * n) / most } : undefined}
      />
    );
  };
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
  if (perClick(t)) return <ClickCard t={t} onEdit={onEdit} />;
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

function ShopCard({ r }: { r: ShopItem }) {
  const { state, dispatch } = useGame();
  const afford = state.character.gold >= r.cost;
  return (
    <div className="task shop">
      <div className="shop-icon">{r.icon}</div>
      <div className="task-body">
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

export type BoardPage = "dailies" | "todos" | "rewards";

/** Replaces the hero header on the Shop tab: the art of the place you're in, its name, and your gold. */
export function ShopBanner({ place }: { place: Place | null }) {
  const { state } = useGame();
  const [, icon, name, blurb] = PLACES.find(([p]) => p === place) ?? [null, "🏘️", "Market Square", "Pick a shop to enter"];
  return (
    <header className="shop-banner" style={{ backgroundImage: `linear-gradient(180deg, transparent 30%, #16171b), ${placeArt(place)}` }}>
      <div className="shop-banner-title">
        <h1>
          {icon} {name}
        </h1>
        <span className="place-blurb">{blurb}</span>
      </div>
      <div className="gold-pill">💰 {state.character.gold}</div>
    </header>
  );
}

export function Board({ page, place, setPlace }: { page: BoardPage; place: Place | null; setPlace: (p: Place | null) => void }) {
  const { state, dispatch, today } = useGame();
  const [editing, setEditing] = useState<Editing>(null);
  const [todoTab, setTodoTab] = useState<"active" | "done">("active");
  const [streaksOpen, setStreaksOpen] = useState(false);
  const dailies = state.tasks.filter((t): t is Daily => t.kind === "daily");
  const todos = state.tasks.filter((t): t is Todo => t.kind === "todo");

  const shownDailies = [...dailies]
    .sort(
      (a, b) =>
        Number(!isDueOn(a, today)) - Number(!isDueOn(b, today)) ||
        Number(a.completedOn === today) - Number(b.completedOn === today) ||
        (a.time ?? "99").localeCompare(b.time ?? "99"),
    );
  const dueCount = dailies.filter((t) => !perClick(t) && isDueOn(t, today) && t.completedOn !== today).length;

  const quick = (kind: TaskKind) => (title: string) => dispatch({ type: "saveTask", task: newTask(kind, title) });
  const open = (kind: TaskKind) => () => setEditing({ task: newTask(kind, ""), isNew: true });
  const edit = (task: Task) => () => setEditing({ task, isNew: false });

  return (
    <>
      {page !== "rewards" && (
        <div className="board-top">
          <BossBanner />
        </div>
      )}
      {page === "rewards" && !place && (
        <div className="shop-map">
          {PLACES.map(([p, icon, name, blurb]) => (
            <button key={p} className="shop-place" style={{ backgroundImage: `linear-gradient(180deg, transparent 35%, #000c), ${placeArt(p)}` }} onClick={() => setPlace(p)}>
              <span className="place-icon">{icon}</span>
              <b>{name}</b>
              <span className="place-blurb">{blurb}</span>
            </button>
          ))}
        </div>
      )}
      {page === "rewards" && place && (
        <button className="btn small shop-back" onClick={() => setPlace(null)}>
          ← Back to the market square
        </button>
      )}
      <div className="board single">
        {page === "rewards" && place === "consumables" && <Market kinds={["consumable"]} />}
        {page === "rewards" && place === "equipment" && <Market kinds={["equip"]} />}
        {page === "rewards" && place === "forge" && (
          <>
            <h2 className="forge-head">🎒 Your materials</h2>
            <MaterialBag />
            <Market kinds={["material"]} />
            <h2 className="forge-head">⚒️ Crafting</h2>
            <Crafting />
          </>
        )}
        {page === "dailies" && (
          <Column
            icon="📅"
            title="Dailies"
            count={dueCount}
            addLabel="daily"
            flat
            actions={
              <button className="btn small" onClick={() => setStreaksOpen(true)}>
                🔥 Streaks
              </button>
            }
            onQuickAdd={quick("daily")}
            onAdd={open("daily")}
          >
            {shownDailies.map((t) => (
              <DailyCard key={t.id} t={t} onEdit={edit(t)} />
            ))}
            {!shownDailies.length && <Empty text="Recurring tasks: daily, weekly, monthly or every N days — or no limit, tapped as often as you like." />}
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

        {page === "rewards" && place === "rewards" && (
          <Column
            icon="🎁"
            title="Rewards"
            flat
            count={state.shop.length}
          >
            {state.shop.map((r) => (
              <ShopCard key={r.id} r={r} />
            ))}
            {!state.shop.length && <Empty text="Treat yourself. Add real-life rewards in the Item manager." />}
          </Column>
        )}
      </div>

      {editing && <TaskEditor task={editing.task} isNew={editing.isNew} onClose={() => setEditing(null)} />}
      {streaksOpen && <StreaksDialog dailies={dailies} onClose={() => setStreaksOpen(false)} />}
    </>
  );
}

const DOW = ["S", "M", "T", "W", "T", "F", "S"];

function StreaksDialog({ dailies, onClose }: { dailies: Daily[]; onClose: () => void }) {
  const { state, today } = useGame();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <Modal title="🔥 Daily Streaks: last 7 days" wide onClose={onClose}>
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
                  if (perClick(t)) {
                    // tap-counted dailies keep a per-day count, not history
                    const n = t.counts[d] ?? 0;
                    return (
                      <td key={d}>
                        <span className={`pip ${!n ? (d === today && !t.negative ? "pending" : "rest") : t.negative ? "miss" : "done"}`}>{n || ""}</span>
                      </td>
                    );
                  }
                  const done = t.history.includes(d);
                  const due = d >= gameToday(state.settings, t.createdAt) && isDueOn(t, d);
                  const cls = done ? "done" : !due ? "rest" : d === today ? "pending" : "miss";
                  return (
                    <td key={d}>
                      <span className={`pip ${cls}`}>{done ? "✓" : cls === "miss" ? "✕" : ""}</span>
                    </td>
                  );
                })}
                <td className="num-cell">{perClick(t) ? "–" : t.streak}</td>
                <td className="num-cell muted">{perClick(t) ? "–" : t.bestStreak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No dailies yet.</p>
      )}
    </Modal>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}
