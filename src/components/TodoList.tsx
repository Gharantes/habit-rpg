import { ask } from "../ask";
import { useState, type DragEvent, type ReactNode } from "react";
import { useGame } from "../context";
import { daysBetween, newTask, uid } from "../game";
import type { Todo, TodoSection } from "../types";
import { RewardChips } from "./ui";

const DRAG_TYPE = "application/x-todo-id";
const SEC_TYPE = "application/x-todo-section";

/** Todoist-style list: one row per to-do, grouped under foldable sections. */
export function TodoList({
  tab,
  onEdit,
  onNew,
}: {
  tab: "active" | "done";
  onEdit: (t: Todo) => void;
  onNew: (section: string, title: string) => void;
}) {
  const { state, dispatch } = useGame();
  const sections = state.todoSections ?? [];
  const active = tab === "active";

  // manual order: position in state.tasks, set by dragging
  const todos = state.tasks.filter(
    (t): t is Todo => t.kind === "todo" && t.done === !active,
  );
  const inSection = (id: string) =>
    todos.filter((t) => (t.section ?? "") === id);
  const loose = inSection("");

  const rows = (list: Todo[], section: string) =>
    list.map((t, i) => (
      <TodoRow
        key={t.id}
        t={t}
        section={section}
        done={!active}
        next={list[i + 1]?.id ?? null}
        onEdit={() => onEdit(t)}
      />
    ));

  if (!active && !todos.length)
    return (
      <DropZone section="" done>
        <p className="empty">Nothing completed yet.</p>
      </DropZone>
    );

  return (
    <div className="tlist">
      {(active || loose.length > 0) && (
        <SectionBlock
          sec={{
            id: "",
            title: "No section",
            collapsed: !!state.looseCollapsed,
          }}
          count={loose.length}
          editable={active}
          fixed
        >
          {rows(loose, "")}
          {active && <AddRow section="" onMore={(title) => onNew("", title)} />}
        </SectionBlock>
      )}

      {sections.map((sec, i) => {
        const list = inSection(sec.id);
        if (!active && !list.length) return null;
        return (
          <SectionBlock
            key={sec.id}
            sec={sec}
            count={list.length}
            editable={active}
            next={sections[i + 1]?.id ?? null}
          >
            {rows(list, sec.id)}
            {active && (
              <AddRow
                section={sec.id}
                onMore={(title) => onNew(sec.id, title)}
              />
            )}
          </SectionBlock>
        );
      })}

      {active && <AddSection />}
      {active && !todos.length && !sections.length && (
        <p className="empty">
          All clear. Add a quest, or group them with a section.
        </p>
      )}
      {!active && (
        <button
          className="btn ghost small clear"
          onClick={async () =>
            (await ask("Remove all completed to-dos?")) &&
            dispatch({ type: "clearDoneTodos" })
          }
        >
          Clear completed
        </button>
      )}
    </div>
  );
}

/** Wraps a group so to-dos dragged onto it move to the end of that section (and pane). */
function DropZone({
  section,
  done,
  children,
  className = "",
}: {
  section: string;
  done: boolean;
  children: ReactNode;
  className?: string;
}) {
  const { dispatch } = useGame();
  const [over, setOver] = useState(false);
  const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);
  return (
    <div
      className={`tdrop ${className} ${over ? "over" : ""}`}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        // a row underneath already took it: no zone highlight
        setOver(!e.defaultPrevented);
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (e.defaultPrevented) return; // dropped on a row, which placed it
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (id) dispatch({ type: "moveTodo", id, section, before: null, done });
      }}
    >
      {children}
    </div>
  );
}

/** fixed: the built-in "No section" group, which folds but can't be renamed or deleted */
function SectionBlock({
  sec,
  count,
  editable,
  fixed = false,
  next = null,
  children,
}: {
  sec: TodoSection;
  count: number;
  editable: boolean;
  fixed?: boolean;
  next?: string | null;
  children: ReactNode;
}) {
  const { dispatch } = useGame();
  const [renaming, setRenaming] = useState(false);
  const [drop, setDrop] = useState<"above" | "below" | null>(null);
  const half = (e: DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? "above" : "below";
  };
  const [name, setName] = useState(sec.title);
  const save = (patch: Partial<TodoSection>) =>
    dispatch({ type: "saveSection", section: { ...sec, ...patch } });
  const fold = () =>
    fixed
      ? dispatch({ type: "foldLoose" })
      : save({ collapsed: !sec.collapsed });
  const renamable = editable && !fixed;
  const commit = () => {
    setRenaming(false);
    if (name.trim() && name.trim() !== sec.title) save({ title: name.trim() });
    else setName(sec.title);
  };

  // sections reorder among themselves; "No section" stays on top
  const sortable = editable && !fixed;
  return (
    <div
      className={`tsec-wrap ${drop ? `drop-${drop}` : ""}`}
      onDragOver={(e) => {
        if (!sortable || !e.dataTransfer.types.includes(SEC_TYPE)) return;
        e.preventDefault();
        setDrop(half(e));
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(SEC_TYPE);
        setDrop(null);
        if (!id || !sortable) return;
        e.preventDefault();
        dispatch({
          type: "moveSection",
          id,
          before: half(e) === "above" ? sec.id : next,
        });
      }}
    >
      <DropZone section={sec.id} done={!editable} className="tsec">
        <div
          className="tsec-head"
          draggable={sortable && !renaming}
          onDragStart={(e) => {
            e.dataTransfer.setData(SEC_TYPE, sec.id);
            e.dataTransfer.effectAllowed = "move";
          }}
        >
          <button
            className={`fold ${sec.collapsed ? "" : "open"}`}
            onClick={fold}
            title={sec.collapsed ? "Expand" : "Collapse"}
          >
            ›
          </button>
          {renaming ? (
            <input
              className="tsec-input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") commit();
                if (e.key === "Escape") {
                  setName(sec.title);
                  setRenaming(false);
                }
              }}
            />
          ) : (
            <span
              className="tsec-title"
              onClick={fold}
              onDoubleClick={() => renamable && setRenaming(true)}
            >
              {sec.title}
            </span>
          )}
          <span className="tsec-count">{count}</span>
          {renamable && !renaming && (
            <span className="tsec-tools">
              <button
                className="icon-btn"
                title="Rename"
                onClick={() => setRenaming(true)}
              >
                ✎
              </button>
              <button
                className="icon-btn"
                title="Delete section"
                onClick={async () =>
                  (await ask(
                    `Delete section "${sec.title}"?${count ? " Its to-dos are kept, without a section." : ""}`,
                  )) && dispatch({ type: "deleteSection", id: sec.id })
                }
              >
                🗑
              </button>
            </span>
          )}
        </div>
        {!sec.collapsed && <div className="tsec-body">{children}</div>}
      </DropZone>
    </div>
  );
}

function TodoRow({
  t,
  section,
  done,
  next,
  onEdit,
}: {
  t: Todo;
  section: string;
  done: boolean;
  next: string | null;
  onEdit: () => void;
}) {
  const { state, dispatch, today } = useGame();
  const [open, setOpen] = useState(true);
  const [drop, setDrop] = useState<"above" | "below" | null>(null);
  const half = (e: DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? "above" : "below";
  };
  const overdue = !t.done && t.due && t.due < today;
  const dueLabel =
    t.due && !t.done
      ? (() => {
          const d = daysBetween(today, t.due);
          if (d === 0) return "Today";
          if (d === 1) return "Tomorrow";
          if (d < 0) return `${-d}d overdue`;
          return `in ${d}d`;
        })()
      : null;
  const subs = t.checklist;
  const doneSubs = subs.filter((i) => i.done).length;

  const showSubs = open && !t.done && subs.length > 0;
  return (
    <div
      className={`titem ${showSubs ? "has-subs" : ""} ${drop ? `drop-${drop}` : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setDrop(half(e));
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (!id) return;
        e.preventDefault();
        setDrop(null);
        dispatch({
          type: "moveTodo",
          id,
          section,
          before: half(e) === "above" ? t.id : next,
          done,
        });
      }}
    >
      <div
        className={`trow ${t.done ? "is-done" : ""}`}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, t.id);
          e.dataTransfer.effectAllowed = "move";
        }}
      >
        {subs.length > 0 ? (
          <button
            className={`fold ${open ? "open" : ""}`}
            onClick={() => setOpen(!open)}
            title={open ? "Hide sub-tasks" : "Show sub-tasks"}
          >
            ›
          </button>
        ) : (
          <span className="fold-space" />
        )}
        <button
          className={`circle prio-${t.priority} ${t.done ? "on" : ""}`}
          onClick={() => dispatch({ type: "toggleTodo", id: t.id })}
          title={t.done ? "Mark not done" : "Complete"}
        >
          ✓
        </button>
        <div className="trow-body" onClick={onEdit}>
          <div className="trow-title">{t.title}</div>
          {t.notes && <div className="trow-notes">{t.notes}</div>}
          <div className="trow-meta">
            {dueLabel && (
              <span className={overdue ? "bad" : "due"}>📅 {dueLabel}</span>
            )}
            {subs.length > 0 && (
              <span>
                ☑ {doneSubs}/{subs.length}
              </span>
            )}
            {t.category && <span># {t.category}</span>}
            <RewardChips
              reward={t.reward}
              attributes={state.attributes}
              skills={state.skills}
            />
          </div>
        </div>
      </div>
      {showSubs &&
        subs.map((i) => (
          <div key={i.id} className={`trow sub ${i.done ? "is-done" : ""}`}>
            <span className="fold-space" />
            <button
              className={`circle small ${i.done ? "on" : ""}`}
              onClick={() =>
                dispatch({ type: "toggleCheck", taskId: t.id, itemId: i.id })
              }
            >
              ✓
            </button>
            <div className="trow-body" onClick={onEdit}>
              <div className="trow-title">{i.text}</div>
            </div>
          </div>
        ))}
    </div>
  );
}

/** "+ Add to-do" row that turns into an inline input. */
function AddRow({
  section,
  onMore,
}: {
  section: string;
  onMore: (title: string) => void;
}) {
  const { dispatch } = useGame();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  if (!editing)
    return (
      <button className="tadd" onClick={() => setEditing(true)}>
        <span className="tadd-plus">＋</span> Add to-do
      </button>
    );
  const add = () => {
    if (text.trim())
      dispatch({
        type: "saveTask",
        task: { ...(newTask("todo", text.trim()) as Todo), section },
      });
    setText("");
  };
  return (
    <div className="tadd-form">
      <input
        autoFocus
        placeholder="To-do name… (Enter to add, Esc to close)"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") add();
          if (e.key === "Escape") {
            setText("");
            setEditing(false);
          }
        }}
        onBlur={() => !text.trim() && setEditing(false)}
      />
      <button
        className="btn small"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onMore(text.trim())}
        title="Open the full editor"
      >
        More…
      </button>
    </div>
  );
}

function AddSection() {
  const { dispatch } = useGame();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const add = () => {
    if (text.trim())
      dispatch({
        type: "saveSection",
        section: { id: uid(), title: text.trim(), collapsed: false },
      });
    setText("");
    setEditing(false);
  };
  if (!editing)
    return (
      <button className="tadd-section" onClick={() => setEditing(true)}>
        <span>Add section</span>
      </button>
    );
  return (
    <div className="tadd-form section">
      <input
        autoFocus
        placeholder="Section name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") add();
          if (e.key === "Escape") setEditing(false);
        }}
        onBlur={add}
      />
    </div>
  );
}
