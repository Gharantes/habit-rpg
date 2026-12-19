import { useState } from "react";
import { useGame } from "../context";
import { ITEMS, RARITY_COLOR, craftable, marketItems, marketMode, statLine, type ItemDef } from "../data/items";
import { RANKS } from "../data/world";
import { combatStats, marketPrice, sellPrice } from "../game";
import type { Slot } from "../types";
import { ItemIcon } from "./ItemIcon";
import { AiHeroPanel } from "./AiHero";
import { Modal } from "./ui";

const SLOTS: [Slot, string, string][] = [
  ["head", "Head", "⛑️"],
  ["torso", "Body", "👕"],
  ["legs", "Legs", "👖"],
  ["feet", "Feet", "🥾"],
  ["weapon", "Weapon", "🗡️"],
  ["offhand", "Off-hand", "🛡️"],
];

const STAT_KEYS: [keyof NonNullable<ItemDef["stats"]>, string, string][] = [
  ["atk", "ATK", ""],
  ["mag", "MAG", ""],
  ["def", "DEF", ""],
  ["hp", "HP", ""],
  ["crit", "CRIT", "%"],
];

/** Stat change from swapping `current` for `next` in the same slot. */
function statDiff(next: ItemDef, current?: ItemDef) {
  return STAT_KEYS.map(([k, label, unit]) => {
    const d = (next.stats?.[k] ?? 0) - (current?.stats?.[k] ?? 0);
    return d ? { label, d, unit } : null;
  }).filter((x) => x !== null);
}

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
  const diff = statDiff(it, current);
  return (
    <Modal
      title={it.name}
      onClose={onClose}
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
          <p style={{ color: RARITY_COLOR[it.rarity], textTransform: "capitalize", margin: "0 0 6px" }}>
            {it.rarity} {it.kind === "equip" ? it.slot : it.kind}
          </p>
          <p>{it.desc}</p>
          {it.stats && <p className="good">{statLine(it)}</p>}
          {it.kind === "equip" && !equippedIn && (
            <div className="compare">
              <div className="hint">Compared with {current ? current.name : "an empty slot"}:</div>
              {diff.length ? (
                diff.map((x) => (
                  <span key={x.label} className={x.d > 0 ? "good" : "bad"}>
                    {x.d > 0 ? "▲ +" : "▼ "}
                    {x.d}
                    {x.unit} {x.label}
                  </span>
                ))
              ) : (
                <span className="muted">No stat change</span>
              )}
            </div>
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

export function HeroView() {
  const { state, dispatch } = useGame();
  const c = state.character;
  const [open, setOpen] = useState<string | null>(null);
  const st = combatStats(state);
  const inv = Object.entries(c.inventory).filter(([, n]) => n > 0);
  const kinds: [string, string][] = [
    ["equip", "Equipment"],
    ["consumable", "Consumables"],
    ["material", "Materials"],
  ];

  return (
    <div className="hero-view">
      <section className="card doll-card">
        <AiHeroPanel />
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
        <div className="slots">
          {SLOTS.map(([slot, label, icon]) => {
            const id = c.equipment[slot];
            const it = id ? ITEMS[id] : undefined;
            return (
              <div
                key={slot}
                className={`slot ${it ? "" : "slot-empty"}`}
                style={it ? { borderColor: RARITY_COLOR[it.rarity] + "88", cursor: "pointer" } : undefined}
                onClick={it ? () => setOpen(id!) : undefined}
              >
                <span className="slot-icon">{it ? <ItemIcon id={id!} size={36} bodyType={c.appearance.bodyType} /> : icon}</span>
                <div className="grow">
                  <div className="slot-label">{label}</div>
                  <div className="slot-item">{it ? it.name : <span className="muted">Empty</span>}</div>
                  {it && <div className="hint">{statLine(it) || "Cosmetic"}</div>}
                </div>
                {it && (
                  <button className="icon-btn" title="Unequip" onClick={(e) => (e.stopPropagation(), dispatch({ type: "unequip", slot }))}>
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="card span2">
        <h3 className="card-title">🎒 Inventory</h3>
        {inv.length ? (
          kinds.map(([k, label]) => {
            const items = inv.filter(([id]) => ITEMS[id]?.kind === k);
            if (!items.length) return null;
            return (
              <div key={k}>
                <h4 className="sub">{label}</h4>
                <div className="item-grid">
                  {items.map(([id, n]) => (
                    <ItemTile key={id} id={id} count={n} onClick={() => setOpen(id)} />
                  ))}
                </div>
              </div>
            );
          })
        ) : (
          <p className="empty">Your bag is empty. Finish tasks and win battles to find loot.</p>
        )}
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

/** Crafting recipes, shown on the Shop page. */
export function Crafting() {
  const { state, dispatch } = useGame();
  const c = state.character;
  return (
    <div className="recipes">
      {!craftable().length && <p className="empty">Nothing can be crafted. Give items a recipe in the Items tab.</p>}
      {craftable().map((it) => {
        const r = it.recipe!;
        const ok = c.gold >= r.gold && Object.entries(r.mats).every(([id, n]) => (c.inventory[id] ?? 0) >= n);
        const worn = it.slot && c.equipment[it.slot] ? ITEMS[c.equipment[it.slot]!] : undefined;
        const diff = it.kind === "equip" ? statDiff(it, worn) : [];
        return (
          <div key={it.id} className={`recipe ${ok ? "" : "dim"}`}>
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
              {it.kind === "equip" && (
                <div className="compare">
                  <span className="hint">vs {worn ? worn.name : "empty slot"}:</span>
                  {worn?.id === it.id ? (
                    <span className="muted">already equipped</span>
                  ) : diff.length ? (
                    diff.map((x) => (
                      <span key={x.label} className={x.d > 0 ? "good" : "bad"}>
                        {x.d > 0 ? "▲ +" : "▼ "}
                        {x.d}
                        {x.unit} {x.label}
                      </span>
                    ))
                  ) : (
                    <span className="muted">No stat change</span>
                  )}
                </div>
              )}
            </div>
            <button className="btn small primary" disabled={!ok} onClick={() => dispatch({ type: "craft", itemId: it.id })}>
              Craft
            </button>
          </div>
        );
      })}
    </div>
  );
}
