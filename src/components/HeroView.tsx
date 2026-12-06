import { useState } from "react";
import { useGame } from "../context";
import { ITEMS, RARITY_COLOR, RECIPES, type ItemDef } from "../data/items";
import { combatStats, marketPrice, sellPrice } from "../game";
import type { Slot } from "../types";
import { ItemIcon } from "./ItemIcon";
import { AiHeroPanel, ForgeModal } from "./AiHero";
import { Modal } from "./ui";

const SLOTS: [Slot, string, string][] = [
  ["head", "Head", "⛑️"],
  ["torso", "Body", "👕"],
  ["legs", "Legs", "👖"],
  ["feet", "Feet", "🥾"],
  ["weapon", "Weapon", "🗡️"],
  ["offhand", "Off-hand", "🛡️"],
];

function statLine(it: ItemDef) {
  const s = it.stats ?? {};
  const parts = [
    s.atk && `+${s.atk} ATK`,
    s.mag && `+${s.mag} MAG`,
    s.def && `+${s.def} DEF`,
    s.hp && `+${s.hp} HP`,
    s.crit && `+${s.crit}% CRIT`,
  ].filter(Boolean);
  return parts.join(" · ");
}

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

function ItemTile({ id, count, onClick, price }: { id: string; count?: number; onClick?: () => void; price?: number }) {
  const { state } = useGame();
  const it = ITEMS[id];
  if (!it) return null;
  return (
    <button className="item-tile" onClick={onClick} style={{ borderColor: RARITY_COLOR[it.rarity] + "88" }} title={`${it.name}\n${it.desc}`}>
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
          {state.market.items.includes(id) && (
            <button className="btn" disabled={c.gold < marketPrice(id)} onClick={() => dispatch({ type: "buyMarket", itemId: id })}>
              Buy for {marketPrice(id)}g
            </button>
          )}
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
  const [tab, setTab] = useState<"inventory" | "market" | "crafting">("inventory");
  const [open, setOpen] = useState<string | null>(null);
  const [forge, setForge] = useState(false);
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
        <div className="tabs-mini wide">
          {(["inventory", "market", "crafting"] as const).map((t) => (
            <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "inventory" ? "🎒 Inventory" : t === "market" ? "🏪 Daily Market" : "⚒️ Crafting"}
            </button>
          ))}
        </div>

        {tab === "inventory" && (
          <div className="row" style={{ justifyContent: "flex-end", marginBottom: 6 }}>
            <button className="btn small" onClick={() => setForge(true)}>
              ⚒️ Forge an item with AI
            </button>
          </div>
        )}
        {tab === "inventory" &&
          (inv.length ? (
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
          ))}

        {tab === "market" && (
          <>
            <p className="hint">
              Restocks every day. Better gear shows up as your rank rises. You have <b className="gold-t">💰 {c.gold}</b>.
            </p>
            <div className="item-grid">
              {state.market.items.map((id) => (
                <div key={id} className="market-cell">
                  <ItemTile id={id} price={marketPrice(id)} onClick={() => setOpen(id)} />
                  <button className="btn small primary" disabled={c.gold < marketPrice(id)} onClick={() => dispatch({ type: "buyMarket", itemId: id })}>
                    Buy
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "crafting" && (
          <div className="recipes">
            {RECIPES.map((r) => {
              const it = ITEMS[r.result];
              const ok = c.gold >= r.gold && Object.entries(r.mats).every(([id, n]) => (c.inventory[id] ?? 0) >= n);
              return (
                <div key={r.id} className={`recipe ${ok ? "" : "dim"}`}>
                  <ItemIcon id={r.result} size={36} bodyType={c.appearance.bodyType} />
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
                  <button className="btn small primary" disabled={!ok} onClick={() => dispatch({ type: "craft", recipeId: r.id })}>
                    Craft
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {open && <ItemModal id={open} onClose={() => setOpen(null)} />}
      {forge && <ForgeModal onClose={() => setForge(false)} />}
    </div>
  );
}
