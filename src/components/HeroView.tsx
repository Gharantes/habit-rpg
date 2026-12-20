import { useState } from "react";
import { useGame } from "../context";
import { ITEMS, RARITY_COLOR, craftable, marketItems, marketMode, statLine, type ItemDef } from "../data/items";
import { RANKS } from "../data/world";
import { combatStats, marketPrice, sellPrice } from "../game";
import type { Slot } from "../types";
import { ItemIcon } from "./ItemIcon";
import { AiHeroPanel, DescribeHeroModal } from "./AiHero";
import { Modal } from "./ui";
import { HeroInfo, HeroPills, type View } from "./Header";

export const SLOTS: [Slot, string, string][] = [
  ["head", "Head", "⛑️"],
  ["torso", "Body", "👕"],
  ["legs", "Legs", "👖"],
  ["feet", "Feet", "🥾"],
  ["weapon", "Weapon", "🗡️"],
  ["offhand", "Off-hand", "🛡️"],
];

// The bag has no real capacity; empty cells are only drawn to make it read as a grid.
const BAG_COLS = 6;
const BAG_MIN = 24;

const STAT_KEYS: [keyof NonNullable<ItemDef["stats"]>, string, string][] = [
  ["atk", "ATK", ""],
  ["mag", "MAG", ""],
  ["def", "DEF", ""],
  ["hp", "HP", ""],
  ["crit", "CRIT", "%"],
];

function ItemTile({ id, count, onClick, price, locked }: { id: string; count?: number; onClick?: () => void; price?: number; locked?: boolean }) {
  const { state } = useGame();
  const it = ITEMS[id];
  if (!it) return null;
  return (
    <button className={`item-tile ${locked ? "locked" : ""}`} onClick={onClick} style={{ borderColor: RARITY_COLOR[it.rarity] + "88" }} title={`${it.name}\n${it.desc}`}>
      <ItemIcon id={id} size={44} bodyType={state.character.appearance.bodyType} />
      <span className="item-name">{it.name}</span>
      <span className="item-rarity" style={{ color: RARITY_COLOR[it.rarity] }}>
        {it.rarity}
      </span>
      {count !== undefined && count > 1 && <span className="item-count">×{count}</span>}
      {price !== undefined && <span className="item-price">💰 {price}</span>}
    </button>
  );
}

function ItemModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, dispatch } = useGame();
  const it = ITEMS[id];
  const owned = state.character.inventory[id] ?? 0;
  const equippedIn = (Object.entries(state.character.equipment) as [Slot, string][]).find(([, v]) => v === id)?.[0];
  const c = state.character;
  const current = it.slot && c.equipment[it.slot] ? ITEMS[c.equipment[it.slot]!] : undefined;
  const keys = STAT_KEYS.filter(([k]) => it.stats?.[k] || current?.stats?.[k]);
  return (
    <Modal
      title={it.name}
      onClose={onClose}
      wide={it.kind === "equip"}
      footer={
        <>
          {owned > 0 && (
            <button className="btn ghost" onClick={() => dispatch({ type: "sellItem", itemId: id })}>
              Sell for {sellPrice(id)}g
            </button>
          )}
          <span className="spacer" />
          {marketMode(it) !== "off" &&
            ((it.minRank ?? 0) > c.rank ? (
              <button className="btn" disabled>
                🔒 Rank {RANKS[it.minRank!]?.letter} required
              </button>
            ) : (
              <button className="btn" disabled={c.gold < marketPrice(id)} onClick={() => dispatch({ type: "buyMarket", itemId: id })}>
                Buy for {marketPrice(id)}g
              </button>
            ))}
          {it.kind === "equip" && owned > 0 && (
            <button className="btn primary" onClick={() => (dispatch({ type: "equip", itemId: id }), onClose())}>
              Equip
            </button>
          )}
          {equippedIn && (
            <button className="btn" onClick={() => (dispatch({ type: "unequip", slot: equippedIn }), onClose())}>
              Unequip
            </button>
          )}
          {it.kind === "consumable" && owned > 0 && (
            <button className="btn primary" onClick={() => dispatch({ type: "useItem", itemId: id })}>
              Use
            </button>
          )}
        </>
      }
    >
      <div className="item-detail">
        <div className="grow">
          {it.kind === "equip" ? (
            <div className="cmp" style={{ marginBottom: 12 }}>
              <StatCard it={current} tag="Equipped" keys={keys} />
              <StatCard it={it} tag="This item" vs={current ?? null} keys={keys} />
            </div>
          ) : (
            <>
              <p style={{ color: RARITY_COLOR[it.rarity], textTransform: "capitalize", margin: "0 0 6px" }}>{it.kind}</p>
              {it.stats && <p className="good">{statLine(it)}</p>}
              <p>{it.desc}</p>
            </>
          )}
          <p className="muted">
            Owned: {owned}
            {equippedIn ? " (+1 equipped)" : ""}
          </p>
        </div>
      </div>
    </Modal>
  );
}

/** Fold-out card beside the hero picture: gender, age and description, editable in the describe dialog. */
function HeroDetails() {
  const { state, dispatch } = useGame();
  const ai = state.character.ai;
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  // saved as you change them; no reset, so the picture stays until you redraw from the dialog
  const set = (patch: { gender?: string; age?: number }) => dispatch({ type: "setAi", patch });
  return (
    <div className="hero-extra">
      <button className="btn small" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? "▾" : "▸"} About your hero
      </button>
      {open && (
        <div className="hero-extra-body">
          <label className="hero-extra-field">
            <span className="slot-label">Gender</span>
            <select value={ai?.gender ?? ""} onChange={(e) => set({ gender: e.target.value || undefined })}>
              <option value="">Not set</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>
          <label className="hero-extra-field">
            <span className="slot-label">Age</span>
            <input
              type="number"
              min={0}
              value={ai?.age ?? ""}
              placeholder="Not set"
              onChange={(e) => set({ age: Math.max(0, Math.round(Number(e.target.value))) || undefined })}
            />
          </label>
          <div>
            <div className="slot-label">Description</div>
            <div className={ai?.description ? "hero-extra-val" : "muted"}>{ai?.description || "Not set"}</div>
          </div>
          <button className="btn small" onClick={() => setEdit(true)}>
            ✍️ Edit
          </button>
        </div>
      )}
      {edit && <DescribeHeroModal onClose={() => setEdit(false)} />}
    </div>
  );
}

export function HeroView({ setView }: { setView: (v: View) => void }) {
  const { state, dispatch } = useGame();
  const c = state.character;
  const [open, setOpen] = useState<string | null>(null);
  const st = combatStats(state);
  const inv = Object.entries(c.inventory).filter(([, n]) => n > 0);
  const kinds: [string, string][] = [
    ["all", "All"],
    ["equip", "Gear"],
    ["consumable", "Consumables"],
    ["material", "Materials"],
  ];
  const [tab, setTab] = useState("all");
  const shown = inv.filter(([id]) => ITEMS[id] && (tab === "all" || ITEMS[id].kind === tab));

  return (
    <div className="hero-view">
      <section className="card doll-card span2">
        <HeroDetails />
        <AiHeroPanel />
        <div className="hero-info">
          <HeroInfo />
          <div className="hero-pills">
            <span className="level-chip">LV {c.level}</span>
            <HeroPills setView={setView} />
          </div>
        </div>
        <div className="combat-stats">
          <span title="Attack: level + Strength + gear">⚔️ ATK <b>{st.atk}</b></span>
          <span title="Magic: level + Intellect + gear">🔮 MAG <b>{st.mag}</b></span>
          <span title="Defense: level + Vitality + gear">🛡️ DEF <b>{st.def}</b></span>
          <span title="Battle HP: level + Vitality + gear">❤️ HP <b>{st.maxHp}</b></span>
          <span title="Critical chance: Spirit + gear">🎯 CRIT <b>{st.crit}%</b></span>
          <span title="Battle gold bonus: Charisma">💰 Loot <b>×{st.goldBonus.toFixed(2)}</b></span>
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">🎽 Equipment</h3>
        <div className="doll">
          <span className="doll-figure">🧍</span>
          {SLOTS.map(([slot, label, icon]) => {
            const id = c.equipment[slot];
            const it = id ? ITEMS[id] : undefined;
            return (
              <button
                key={slot}
                className={`gcell doll-${slot} ${it ? "" : "gcell-empty"}`}
                style={it ? ({ "--rar": RARITY_COLOR[it.rarity] } as React.CSSProperties) : undefined}
                title={it ? `${it.name}\n${statLine(it) || "Cosmetic"}` : `${label}: empty`}
                onClick={it ? () => setOpen(id!) : undefined}
                onContextMenu={it ? (e) => (e.preventDefault(), dispatch({ type: "unequip", slot })) : undefined}
              >
                {it ? <ItemIcon id={id!} size={44} bodyType={c.appearance.bodyType} /> : <span className="gcell-ghost">{icon}</span>}
                <span className="gcell-label">{label}</span>
              </button>
            );
          })}
        </div>
        <p className="hint doll-hint">Click to inspect · right-click to unequip</p>
      </section>

      <section className="card">
        <h3 className="card-title">
          🎒 Bag <span className="muted">{shown.length} items</span>
        </h3>
        <div className="seg bag-tabs">
          {kinds.map(([k, label]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="bag">
          {Array.from({ length: Math.max(BAG_MIN, Math.ceil(shown.length / BAG_COLS) * BAG_COLS) }, (_, i) => {
            const [id, n] = shown[i] ?? [];
            const it = id ? ITEMS[id] : undefined;
            return it ? (
              <button
                key={id}
                className="gcell"
                style={{ "--rar": RARITY_COLOR[it.rarity] } as React.CSSProperties}
                title={`${it.name} (${it.rarity})${statLine(it) ? "\n" + statLine(it) : ""}`}
                onClick={() => setOpen(id!)}
              >
                <ItemIcon id={id!} size={40} bodyType={c.appearance.bodyType} />
                {n! > 1 && <span className="gcell-count">{n}</span>}
              </button>
            ) : (
              <div key={`e${i}`} className="gcell gcell-empty" />
            );
          })}
        </div>
        {!inv.length && <p className="empty">Your bag is empty. Finish tasks and win battles to find loot.</p>}
      </section>

      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Daily market, shown on the Shop page. */
const MARKET_SECTIONS = [
  ["consumable", "🧪", "Consumables"],
  ["material", "🪨", "Materials"],
  ["equip", "⚔️", "Equipment"],
] as const;

export function Market({ kinds }: { kinds: string[] }) {
  const { state, dispatch } = useGame();
  const c = state.character;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {MARKET_SECTIONS.filter(([k]) => kinds.includes(k)).map(([kind, icon, title]) => {
        const ids = marketItems()
          .filter((it) => it.kind === kind)
          .sort((a, b) => (a.minRank ?? 0) - (b.minRank ?? 0) || a.price - b.price)
          .map((it) => it.id);
        return (
          !!ids.length && (
            <section key={kind} className="column flat market-sec">
              <div className="col-head">
                <h2>
                  <span className="col-icon">{icon}</span> {title} <span className="count">{ids.length}</span>
                </h2>
              </div>
              <div className="item-grid">
                {ids.map((id) => {
                  const need = ITEMS[id].minRank ?? 0;
                  const locked = need > c.rank;
                  return (
                    <div key={id} className="market-cell">
                      <ItemTile id={id} price={marketPrice(id)} locked={locked} onClick={() => setOpen(id)} />
                      {locked ? (
                        <button className="btn small" disabled title={`Reach rank ${RANKS[need]?.letter} (${RANKS[need]?.title}) to buy this`}>
                          🔒 Rank {RANKS[need]?.letter} only
                        </button>
                      ) : (
                        <button className="btn small primary" disabled={c.gold < marketPrice(id)} onClick={() => dispatch({ type: "buyMarket", itemId: id })}>
                          Buy
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )
        );
      })}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Materials in the bag, shown in the Forge. */
export function MaterialBag() {
  const { state } = useGame();
  const [open, setOpen] = useState<string | null>(null);
  const mats = Object.entries(state.character.inventory).filter(([id, n]) => n > 0 && ITEMS[id]?.kind === "material");
  return (
    <>
      {mats.length ? (
        <div className="item-grid">
          {mats.map(([id, n]) => (
            <ItemTile key={id} id={id} count={n} onClick={() => setOpen(id)} />
          ))}
        </div>
      ) : (
        <p className="empty">You have no materials yet.</p>
      )}
      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** One side of the craft popup: an item's stats, with changes against `vs` when given. */
function StatCard({ it, tag, vs, keys }: { it?: ItemDef; tag: string; vs?: ItemDef | null; keys: typeof STAT_KEYS }) {
  const { state } = useGame();
  return (
    <div className="cmp-card" style={it ? { borderColor: RARITY_COLOR[it.rarity] + "88" } : undefined}>
      <div className="cmp-tag">{tag}</div>
      {it ? (
        <>
          <div className="cmp-head">
            <ItemIcon id={it.id} size={56} bodyType={state.character.appearance.bodyType} />
            <div>
              <b style={{ color: RARITY_COLOR[it.rarity] }}>{it.name}</b>
              <div className="hint" style={{ textTransform: "capitalize" }}>
                {it.rarity} {it.kind === "equip" ? it.slot : it.kind}
              </div>
            </div>
          </div>
          {it.desc && <p className="hint" style={{ margin: "0 0 8px" }}>{it.desc}</p>}
          {keys.length ? (
            keys.map(([k, label, unit]) => {
              const v = it.stats?.[k] ?? 0;
              const d = vs !== undefined ? v - (vs?.stats?.[k] ?? 0) : 0;
              return (
                <div key={k} className="cmp-row">
                  <span>{label}</span>
                  <b>
                    {v}
                    {unit}
                  </b>
                  <span className={d > 0 ? "good" : d < 0 ? "bad" : "muted"}>{d ? `${d > 0 ? "▲ +" : "▼ "}${d}${unit}` : ""}</span>
                </div>
              );
            })
          ) : (
            <p className="hint">{it.kind === "equip" ? "No stats" : it.desc}</p>
          )}
        </>
      ) : (
        <p className="empty">Nothing equipped</p>
      )}
    </div>
  );
}

/** Game-style craft popup: what's worn in the slot next to what the recipe makes. */
function CraftModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, dispatch } = useGame();
  const c = state.character;
  const it = ITEMS[id];
  const r = it.recipe!;
  const ok = c.gold >= r.gold && Object.entries(r.mats).every(([m, n]) => (c.inventory[m] ?? 0) >= n);
  const gear = it.kind === "equip";
  const worn = gear && it.slot && c.equipment[it.slot] ? ITEMS[c.equipment[it.slot]!] : undefined;
  const keys = STAT_KEYS.filter(([k]) => it.stats?.[k] || worn?.stats?.[k]);
  return (
    <Modal
      title={`Craft ${it.name}${r.qty > 1 ? ` ×${r.qty}` : ""}`}
      onClose={onClose}
      wide={gear}
      footer={
        <>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!ok} onClick={() => dispatch({ type: "craft", itemId: id })}>
            Craft
          </button>
        </>
      }
    >
      <div className="cmp">
        {gear && <StatCard it={worn} tag="Equipped" keys={keys} />}
        <StatCard it={it} tag="Crafting" vs={gear ? worn ?? null : undefined} keys={keys} />
      </div>
      <div className="mats" style={{ marginTop: 12 }}>
        {Object.entries(r.mats).map(([m, n]) => {
          const have = c.inventory[m] ?? 0;
          return (
            <span key={m} className={`mat ${have >= n ? "ok" : ""}`}>
              {ITEMS[m].icon} {ITEMS[m].name} {have}/{n}
            </span>
          );
        })}
        <span className={`mat ${c.gold >= r.gold ? "ok" : ""}`}>💰 {r.gold}</span>
      </div>
    </Modal>
  );
}

/** Crafting recipes, shown on the Shop page. */
export function Crafting() {
  const { state, dispatch } = useGame();
  const c = state.character;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="recipes">
      {!craftable().length && <p className="empty">Nothing can be crafted. Give items a recipe in the Items tab.</p>}
      {craftable().map((it) => {
        const r = it.recipe!;
        const ok = c.gold >= r.gold && Object.entries(r.mats).every(([id, n]) => (c.inventory[id] ?? 0) >= n);
        return (
          <div key={it.id} className={`recipe clickable ${ok ? "" : "dim"}`} onClick={() => setOpen(it.id)}>
            <ItemIcon id={it.id} size={36} bodyType={c.appearance.bodyType} />
            <div className="grow">
              <div>
                <b style={{ color: RARITY_COLOR[it.rarity] }}>{it.name}</b>
                {r.qty > 1 && ` ×${r.qty}`} <span className="hint">{statLine(it) || it.desc}</span>
              </div>
              <div className="mats">
                {Object.entries(r.mats).map(([id, n]) => {
                  const have = c.inventory[id] ?? 0;
                  return (
                    <span key={id} className={`mat ${have >= n ? "ok" : ""}`}>
                      {ITEMS[id].icon} {ITEMS[id].name} {have}/{n}
                    </span>
                  );
                })}
                <span className={`mat ${c.gold >= r.gold ? "ok" : ""}`}>💰 {r.gold}</span>
              </div>
            </div>
            <button className="btn small primary" disabled={!ok} onClick={(e) => (e.stopPropagation(), dispatch({ type: "craft", itemId: it.id }))}>
              Craft
            </button>
          </div>
        );
      })}
      {open && <CraftModal id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
