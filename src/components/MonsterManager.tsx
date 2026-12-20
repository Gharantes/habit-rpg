import { ask } from "../ask";
import { useMemo, useState } from "react";
import { useAiImage } from "../ai/images";
import { useGame } from "../context";
import { ITEMS, ITEM_LIST, type ItemDef } from "../data/items";
import { MONSTER_LIST, baseMonster, isBuiltInMonster, type Monster } from "../data/monsters";
import { uid } from "../game";
import { IconPanel } from "./ItemManager";
import { Modal } from "./ui";

const int = (v: string, min = 0) => Math.max(min, Math.round(Number(v) || 0));

export function newMonster(): Monster {
  return { id: `m_${uid().slice(0, 8)}`, name: "", emoji: "👾", level: 1, hp: 30, atk: 5, def: 1, xp: 12, gold: 6, drops: [], desc: "", custom: true };
}

type Filter = "all" | "mine" | "quest" | "edited" | "deleted";

export function MonsterManager() {
  const { state } = useGame();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<{ monster: Monster; isNew: boolean } | null>(null);
  const edited = useMemo(() => new Set((state.customMonsters ?? []).filter((m) => isBuiltInMonster(m.id)).map((m) => m.id)), [state.customMonsters]);
  const deleted = state.deletedMonsters ?? [];

  const source = filter === "deleted" ? deleted.map((id) => baseMonster(id)!).filter(Boolean) : MONSTER_LIST;
  const rows = source
    .filter((m) => {
      if (filter === "mine") return !isBuiltInMonster(m.id) && !m.fromQuest;
      if (filter === "quest") return !!m.fromQuest;
      if (filter === "edited") return edited.has(m.id);
      return true;
    })
    .filter((m) => !q.trim() || `${m.name} ${m.desc ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

  const filters: [Filter, string][] = [
    ["all", "All"],
    ["mine", "✨ Made by me"],
    ["quest", "🧭 Found on quests"],
    ["edited", "✏️ Edited"],
    ["deleted", `🗑️ Deleted${deleted.length ? ` (${deleted.length})` : ""}`],
  ];

  return (
    <div className="item-manager">
      <section>
        <div className="row gap wrap im-toolbar">
          <h3 className="card-title" style={{ margin: 0 }}>
            👹 Monster manager
          </h3>
          <span className="hint">{MONSTER_LIST.length} monsters. Quests pick their fights from this list.</span>
          <span className="spacer" />
          <button className="btn primary" onClick={() => setEditing({ monster: newMonster(), isNew: true })}>
            + New monster
          </button>
        </div>
        <div className="row gap wrap im-toolbar">
          <input className="im-search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="seg">
            {filters.map(([f, label]) => (
              <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="im-table">
          <div className="im-row mm-row im-head">
            <span />
            <span>Monster</span>
            <span>Level</span>
            <span>HP · ATK · DEF</span>
            <span>Reward</span>
            <span>Drops</span>
          </div>
          {rows.map((m) => {
            const gone = filter === "deleted";
            return (
              <div key={m.id} className={`im-row mm-row ${gone ? "dim" : ""}`} onClick={gone ? undefined : () => setEditing({ monster: structuredClone(m), isNew: false })}>
                <MonsterPic m={m} size={32} />
                <span className="im-name">
                  <b>{m.name}</b>
                  {m.fromQuest && <span className="chip cat">found on a quest</span>}
                  {!isBuiltInMonster(m.id) && !m.fromQuest && <span className="chip cat">mine</span>}
                  {edited.has(m.id) && <span className="chip muted">edited</span>}
                  <span className="hint">{m.desc}</span>
                </span>
                <span>Lv {m.level}</span>
                <span className="muted">
                  {m.hp} · ⚔️{m.atk} · 🛡️{m.def}
                </span>
                <span>
                  <span className="xp-t">+{m.xp} XP</span> · <span className="gold-t">+{m.gold}g</span>
                </span>
                <span className="im-recipe">
                  {gone ? (
                    <RestoreButton id={m.id} />
                  ) : m.drops.length ? (
                    m.drops.map(([id, p]) => (
                      <span key={id} title={ITEMS[id]?.name}>
                        {ITEMS[id]?.icon ?? "?"} {Math.round(p * 100)}%
                      </span>
                    ))
                  ) : (
                    <span className="faint">—</span>
                  )}
                </span>
              </div>
            );
          })}
          {!rows.length && <p className="empty">No monsters match.</p>}
        </div>
      </section>
      {editing && <MonsterEditor monster={editing.monster} isNew={editing.isNew} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** The monster's picture, or its emoji when it has none. */
export function MonsterPic({ m, size }: { m: Monster; size: number }) {
  const img = useAiImage(m.img);
  return img ? (
    <img src={img} alt="" width={size} height={size} style={{ objectFit: "cover", borderRadius: 6 }} draggable={false} />
  ) : (
    <span style={{ fontSize: size * 0.8, lineHeight: 1, textAlign: "center", width: size }}>{m.emoji}</span>
  );
}

function RestoreButton({ id }: { id: string }) {
  const { dispatch } = useGame();
  return (
    <button className="btn small" onClick={(e) => (e.stopPropagation(), dispatch({ type: "resetMonster", id }))}>
      Restore
    </button>
  );
}

const STATS: [keyof Monster & ("level" | "hp" | "atk" | "def" | "xp" | "gold"), string, number][] = [
  ["level", "Level", 1],
  ["hp", "HP", 1],
  ["atk", "ATK", 0],
  ["def", "DEF", 0],
  ["xp", "XP reward", 0],
  ["gold", "Gold reward", 0],
];

function MonsterEditor({ monster, isNew, onClose }: { monster: Monster; isNew: boolean; onClose: () => void }) {
  const { state, dispatch } = useGame();
  const [m, setM] = useState<Monster>(monster);
  const patch = (p: Partial<Monster>) => setM((x) => ({ ...x, ...p }));
  const builtIn = isBuiltInMonster(m.id);
  const isEdited = builtIn && (state.customMonsters ?? []).some((x) => x.id === m.id);
  const valid = !!m.name.trim();

  // the shared picture panel speaks items: map its fields onto the monster
  const asItem: ItemDef = { id: m.id, name: m.name, icon: m.emoji, img: m.img, desc: m.desc ?? "", iconPrompt: m.iconPrompt, kind: "material", rarity: "common", price: 0 };
  const patchFromItem = (p: Partial<ItemDef>) =>
    setM((x) => ({
      ...x,
      ...(p.name !== undefined && { name: p.name }),
      ...(p.desc !== undefined && { desc: p.desc }),
      ...("icon" in p && { emoji: p.icon || x.emoji }),
      ...("img" in p && { img: p.img }),
    }));

  const save = () => {
    if (!valid) return;
    dispatch({ type: "saveMonster", monster: { ...m, name: m.name.trim(), desc: m.desc?.trim() } });
    onClose();
  };
  const remove = async () => {
    const how = builtIn ? "You can restore it later from the Deleted filter." : "This can't be undone.";
    if (!(await ask(`Delete "${m.name}"? ${how}`))) return;
    dispatch({ type: "deleteMonster", id: m.id });
    onClose();
  };
  const reset = async () => {
    if (!(await ask(`Undo all your changes to "${m.name}"?`))) return;
    dispatch({ type: "resetMonster", id: m.id });
    onClose();
  };
  const dropOptions = ITEM_LIST.filter((x) => !m.drops.some(([id]) => id === x.id)).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));

  return (
    <Modal
      title={isNew ? "New monster" : `Edit ${monster.name}`}
      onClose={onClose}
      wide
      footer={
        <>
          {!isNew && (
            <button className="btn danger" onClick={remove}>
              Delete
            </button>
          )}
          {isEdited && (
            <button className="btn ghost" onClick={reset}>
              Reset to default
            </button>
          )}
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!valid} onClick={save}>
            {isNew ? "Create" : "Save"}
          </button>
        </>
      }
    >
      <div className="forge">
        <IconPanel it={asItem} patch={patchFromItem} what="monster" />
        <div className="grow">
          <div className="field">
            <label>Name</label>
            <input autoFocus={isNew} value={m.name} onChange={(e) => patch({ name: e.target.value })} placeholder="e.g. Inbox Golem" />
          </div>
          <div className="field">
            <label>Description</label>
            <input value={m.desc ?? ""} onChange={(e) => patch({ desc: e.target.value })} placeholder="One line; quests use it to decide when it shows up" />
          </div>
          {m.fromQuest && <p className="hint">🧭 Found on a quest.</p>}
          <div className="field">
            <label>Stats</label>
            <div className="row gap wrap">
              {STATS.map(([k, label, min]) => (
                <label key={k} className="im-stat">
                  <span>{label}</span>
                  <input type="number" className="num" min={min} value={m[k]} onChange={(e) => patch({ [k]: int(e.target.value, min) })} />
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Drops</label>
            <div className="im-recipe-edit">
              {m.drops.map(([id, p], i) => (
                <div key={id} className="row gap">
                  <span className="grow">
                    {ITEMS[id]?.icon} {ITEMS[id]?.name ?? id}
                    {!ITEMS[id] && <span className="hint warn"> (deleted)</span>}
                  </span>
                  <input
                    type="number"
                    className="num"
                    min={1}
                    max={100}
                    value={Math.round(p * 100)}
                    onChange={(e) => patch({ drops: m.drops.map((d, j) => (j === i ? [id, Math.min(100, int(e.target.value, 1)) / 100] : d)) })}
                  />
                  <span className="hint">%</span>
                  <button className="icon-btn" title="Remove drop" onClick={() => patch({ drops: m.drops.filter((_, j) => j !== i) })}>
                    ✕
                  </button>
                </div>
              ))}
              <select value="" onChange={(e) => e.target.value && patch({ drops: [...m.drops, [e.target.value, 0.25]] })}>
                <option value="">+ Add drop…</option>
                {dropOptions.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.icon} {x.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
