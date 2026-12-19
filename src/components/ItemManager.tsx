import { ask } from "../ask";
import { useMemo, useState } from "react";
import { claudeReady, expandItem, suggestDescriptions, type DescriptionOption } from "../ai/claude";
import { newImageName, saveAiImage, useAiImage } from "../ai/images";
import { aiSettings, generateIcon, useJob } from "../ai/jobs";
import { LOOKS } from "../ai/looks";
import { familyOf } from "../ai/profiles";
import { useComfy } from "../ai/useComfy";
import { useGame } from "../context";
import { ITEMS, ITEM_LIST, RARITY_COLOR, baseItem, isBuiltIn, isLive, marketMode, statLine, type ItemDef, type MarketMode, type Rarity, type Recipe } from "../data/items";
import { RANKS } from "../data/world";
import { newShopItem, uid } from "../game";
import type { ShopItem, Slot } from "../types";
import { ComfyOffline, JobBar, ModelSelect } from "./AiHero";
import { Tabs } from "./Board";
import { GalleryPicker } from "./GalleryView";
import { ItemIcon } from "./ItemIcon";
import { ShopEditor } from "./ShopEditor";
import { Modal } from "./ui";

const SLOT_LABEL: Record<Slot, string> = { head: "Head", torso: "Body", legs: "Legs", feet: "Feet", weapon: "Weapon", offhand: "Off-hand" };
const KIND_LABEL: Record<ItemDef["kind"], string> = { equip: "Equipment", consumable: "Consumable", material: "Material" };
const RARITIES: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
const MARKET_LABEL: Record<MarketMode, string> = { off: "Not sold", always: "In market" };
const STAT_FIELDS: [keyof NonNullable<ItemDef["stats"]>, string][] = [
  ["atk", "ATK"],
  ["mag", "MAG"],
  ["def", "DEF"],
  ["hp", "HP"],
  ["crit", "CRIT %"],
];

const int = (v: string, min = 0) => Math.max(min, Math.round(Number(v) || 0));

export function newItem(): ItemDef {
  return { id: `c_${uid().slice(0, 8)}`, name: "", icon: "✨", kind: "equip", slot: "torso", rarity: "common", price: 20, desc: "", stats: {}, custom: true, market: "off" };
}

function kindLine(it: ItemDef) {
  return it.kind === "equip" ? `${SLOT_LABEL[it.slot ?? "torso"]}` : KIND_LABEL[it.kind];
}

// ------------------------------------------------------------ page

type Filter = "all" | "market" | "craft" | "mine" | "edited" | "deleted";

export function ItemManager() {
  const { state } = useGame();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | ItemDef["kind"]>("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<{ item: ItemDef; isNew: boolean } | null>(null);
  const edited = useMemo(() => new Set((state.customItems ?? []).filter((i) => isBuiltIn(i.id)).map((i) => i.id)), [state.customItems]);
  const deleted = state.deletedItems ?? [];

  const source = filter === "deleted" ? deleted.map((id) => baseItem(id)!).filter(Boolean) : ITEM_LIST;
  const rows = source
    .filter((it) => kind === "all" || it.kind === kind)
    .filter((it) => {
      if (filter === "market") return marketMode(it) !== "off";
      if (filter === "craft") return !!it.recipe;
      if (filter === "mine") return !isBuiltIn(it.id);
      if (filter === "edited") return edited.has(it.id);
      return true;
    })
    .filter((it) => !q.trim() || `${it.name} ${it.desc}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.kind.localeCompare(b.kind) || RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity) || a.name.localeCompare(b.name));

  const filters: [Filter, string][] = [
    ["all", "All"],
    ["market", "🏪 In market"],
    ["craft", "⚒️ Craftable"],
    ["mine", "✨ Made by me"],
    ["edited", "✏️ Edited"],
    ["deleted", `🗑️ Deleted${deleted.length ? ` (${deleted.length})` : ""}`],
  ];

  return (
    <div className="item-manager">
      <section className="card">
        <div className="row gap wrap im-toolbar">
          <h3 className="card-title" style={{ margin: 0 }}>
            🗂️ Item manager
          </h3>
          <span className="hint">{ITEM_LIST.length} items. Decide what exists, what the market sells and what can be crafted.</span>
          <span className="spacer" />
          <button className="btn primary" onClick={() => setEditing({ item: newItem(), isNew: true })}>
            + New item
          </button>
        </div>
        <div className="row gap wrap im-toolbar">
          <input className="im-search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="seg">
            {(["all", "equip", "consumable", "material"] as const).map((k) => (
              <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
                {k === "all" ? "Every kind" : KIND_LABEL[k]}
              </button>
            ))}
          </div>
          <div className="seg">
            {filters.map(([f, label]) => (
              <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="im-table">
          <div className="im-row im-head">
            <span />
            <span>Item</span>
            <span>Kind</span>
            <span>Price</span>
            <span>Market</span>
            <span>Recipe</span>
            <span>Owned</span>
          </div>
          {rows.map((it) => {
            const mode = marketMode(it);
            const owned = (state.character.inventory[it.id] ?? 0) + Object.values(state.character.equipment).filter((x) => x === it.id).length;
            const gone = filter === "deleted";
            return (
              <div key={it.id} className={`im-row ${gone ? "dim" : ""}`} onClick={gone ? undefined : () => setEditing({ item: structuredClone(it), isNew: false })}>
                <ItemIcon id={it.id} size={32} bodyType={state.character.appearance.bodyType} />
                <span className="im-name">
                  <b style={{ color: RARITY_COLOR[it.rarity] }}>{it.name}</b>
                  {!isBuiltIn(it.id) && <span className="chip cat">mine</span>}
                  {edited.has(it.id) && <span className="chip muted">edited</span>}
                  <span className="hint">{statLine(it) || it.desc}</span>
                </span>
                <span className="muted">{kindLine(it)}</span>
                <span className="gold-t">💰 {it.price}</span>
                <span className={mode === "off" ? "faint" : mode === "always" ? "good" : ""}>
                  {MARKET_LABEL[mode]}
                  {mode !== "off" && (it.minRank ?? 0) > 0 && <span className="hint"> · rank {RANKS[it.minRank!]?.letter}+</span>}
                </span>
                <span className="im-recipe">
                  {it.recipe ? (
                    <>
                      {Object.entries(it.recipe.mats).map(([id, n]) => (
                        <span key={id} title={ITEMS[id]?.name}>
                          {ITEMS[id]?.icon}×{n}
                        </span>
                      ))}
                      {it.recipe.gold > 0 && <span>💰{it.recipe.gold}</span>}
                    </>
                  ) : (
                    <span className="faint">—</span>
                  )}
                </span>
                <span>
                  {gone ? (
                    <RestoreButton id={it.id} />
                  ) : (
                    owned || <span className="faint">0</span>
                  )}
                </span>
              </div>
            );
          })}
          {!rows.length && <p className="empty">No items match.</p>}
        </div>
      </section>
      <RewardsCard />
      {editing && <ItemEditor item={editing.item} isNew={editing.isNew} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Real-life rewards: made and edited here, bought in the market. */
function RewardsCard() {
  const { state } = useGame();
  const [editing, setEditing] = useState<{ item: ShopItem; isNew: boolean } | null>(null);
  return (
    <section className="card">
      <div className="row gap wrap im-toolbar">
        <h3 className="card-title" style={{ margin: 0 }}>
          🎁 Rewards
        </h3>
        <span className="hint">Real-life treats you buy with gold in the market.</span>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setEditing({ item: newShopItem(), isNew: true })}>
          + New reward
        </button>
      </div>
      <div className="col-list">
        {state.shop.map((r) => (
          <div key={r.id} className="task shop" onClick={() => setEditing({ item: r, isNew: false })}>
            <div className="shop-icon">{r.icon}</div>
            <div className="task-body">
              <div className="task-title">{r.title}</div>
              {r.notes && <div className="task-notes">{r.notes}</div>}
            </div>
            <span className="gold-t" style={{ paddingRight: 12 }}>💰 {r.cost}</span>
          </div>
        ))}
        {!state.shop.length && <p className="empty">No rewards yet.</p>}
      </div>
      {editing && <ShopEditor item={editing.item} isNew={editing.isNew} onClose={() => setEditing(null)} />}
    </section>
  );
}

function RestoreButton({ id }: { id: string }) {
  const { dispatch } = useGame();
  return (
    <button className="btn small" onClick={() => dispatch({ type: "resetItem", id })}>
      Restore
    </button>
  );
}

// ------------------------------------------------------------ editor

/** Create or edit any item: looks (with AI), stats, market and recipe. */
export function ItemEditor({ item, isNew, onClose }: { item: ItemDef; isNew: boolean; onClose: () => void }) {
  const { state, dispatch } = useGame();
  const [it, setIt] = useState<ItemDef>(item);
  const patch = (p: Partial<ItemDef>) => setIt((x) => ({ ...x, ...p }));
  const [helping, setHelping] = useState(false);
  const builtIn = isBuiltIn(it.id);
  const isEdited = builtIn && (state.customItems ?? []).some((x) => x.id === it.id);
  const mode = marketMode(it);
  const usedIn = ITEM_LIST.filter((x) => x.recipe?.mats[it.id]);

  const valid = !!it.name.trim();
  const save = (give = false) => {
    if (!valid) return;
    const out: ItemDef = { ...it, name: it.name.trim(), desc: it.desc.trim() };
    if (out.kind !== "equip") {
      delete out.slot;
      delete out.stats;
      delete out.anim;
    } else {
      out.slot ??= "torso";
      out.stats = Object.fromEntries(Object.entries(out.stats ?? {}).filter(([, v]) => v)) as ItemDef["stats"];
    }
    if (out.kind !== "consumable") delete out.effect;
    dispatch({ type: "saveItem", item: out, give });
    onClose();
  };
  const remove = async () => {
    const extra = usedIn.length ? `\n\nIt is also removed from the recipes of: ${usedIn.map((x) => x.name).join(", ")}.` : "";
    const how = builtIn ? "You can restore it later from the Deleted filter." : "This can't be undone.";
    if (!await ask(`Delete "${it.name}"? Every copy in your bag or equipment goes too. ${how}${extra}`)) return;
    dispatch({ type: "deleteItem", id: it.id });
    onClose();
  };
  const reset = async () => {
    if (!await ask(`Undo all your changes to "${it.name}"?`)) return;
    dispatch({ type: "resetItem", id: it.id });
    onClose();
  };

  return (
    <Modal
      title={isNew ? "New item" : `Edit ${item.name}`}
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
          {isNew && (
            <button className="btn" disabled={!valid} onClick={() => save(true)} title="Create it and put one in your bag">
              Create &amp; add to bag
            </button>
          )}
          <button className="btn primary" disabled={!valid} onClick={() => save()}>
            {isNew ? "Create" : "Save"}
          </button>
        </>
      }
    >
      <div className="forge">
        <IconPanel it={it} patch={patch} />
        <div className="grow">
          {/* ---------------- basics */}
          <div className="row gap wrap">
            <div className="field grow">
              <label>Name</label>
              <input autoFocus={isNew} value={it.name} onChange={(e) => patch({ name: e.target.value })} placeholder="e.g. Moonlit Hoodie" />
            </div>
          </div>
          <div className="field">
            <label>
              Description{" "}
              <button className="btn small ghost" onClick={() => setHelping(true)}>
                ✨ Help me write it
              </button>
            </label>
            {helping && (
              <DescriptionHelper
                it={it}
                // the lines after the first are the look, one blank line between paragraphs
                onPick={(o) => patch(it.kind === "equip" ? { desc: o.flavour, look: "\n" + [o.looks, o.worn].filter(Boolean).join("\n\n") } : { desc: o.flavour })}
                onClose={() => setHelping(false)}
              />
            )}
            {it.kind === "equip" ? (
              // first line is the description, the lines after it are how it looks on the hero
              <textarea
                rows={3}
                value={it.look === undefined ? it.desc : `${it.desc}\n${it.look}`}
                onChange={(e) => {
                  const i = e.target.value.indexOf("\n");
                  patch(i < 0 ? { desc: e.target.value, look: undefined } : { desc: e.target.value.slice(0, i), look: e.target.value.slice(i + 1) });
                }}
                placeholder={"A line of flavour text\n\nNew paragraphs: how it looks on your hero, e.g. " + (LOOKS[it.id] ?? "black hoodie with a silver moon print")}
              />
            ) : (
              <input value={it.desc} onChange={(e) => patch({ desc: e.target.value })} placeholder="A line of flavour text" />
            )}
          </div>
          <div className="row gap wrap">
            <div className="field">
              <label>Kind</label>
              <select value={it.kind} onChange={(e) => patch({ kind: e.target.value as ItemDef["kind"], slot: it.slot ?? "torso" })}>
                {(Object.keys(KIND_LABEL) as ItemDef["kind"][]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
            {it.kind === "equip" && (
              <div className="field">
                <label>Slot</label>
                <select value={it.slot ?? "torso"} onChange={(e) => patch({ slot: e.target.value as Slot })}>
                  {(Object.keys(SLOT_LABEL) as Slot[]).map((s) => (
                    <option key={s} value={s}>
                      {SLOT_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="field">
              <label>Rarity</label>
              <select value={it.rarity} onChange={(e) => patch({ rarity: e.target.value as Rarity })} style={{ color: RARITY_COLOR[it.rarity], textTransform: "capitalize" }}>
                {RARITIES.map((r) => (
                  <option key={r} value={r} style={{ color: RARITY_COLOR[r] }}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Value (gold)</label>
              <input type="number" className="num" min={0} value={it.price} onChange={(e) => patch({ price: int(e.target.value) })} />
            </div>
          </div>
          <p className="hint" style={{ marginTop: -8 }}>
            The market charges {Math.round(it.price * 1.25)}g, selling one gives back {Math.max(1, Math.floor(it.price * 0.4))}g.
          </p>

          {/* ---------------- what it does */}
          {it.kind === "equip" && (
            <div className="field">
              <label>Stats when equipped</label>
              <div className="row gap wrap">
                {STAT_FIELDS.map(([k, label]) => (
                  <label key={k} className="im-stat">
                    <span>{label}</span>
                    <input
                      type="number"
                      className="num"
                      value={it.stats?.[k] ?? 0}
                      onChange={(e) => patch({ stats: { ...it.stats, [k]: int(e.target.value, -99) } })}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
          {it.kind === "consumable" && <EffectEditor it={it} patch={patch} />}
          {it.kind === "material" && <p className="hint">Materials do nothing on their own; use them as ingredients in recipes.</p>}

          {/* ---------------- market */}
          <div className="field">
            <label>Market</label>
            <div className="row gap wrap">
              <div className="seg">
                {(["off", "always"] as MarketMode[]).map((m) => (
                  <button key={m} className={mode === m ? "on" : ""} onClick={() => patch({ market: m })}>
                    {MARKET_LABEL[m]}
                  </button>
                ))}
              </div>
              {mode !== "off" && (
                <label className="row gap">
                  <span className="hint">buyable from rank</span>
                  <select value={it.minRank ?? 0} onChange={(e) => patch({ minRank: Number(e.target.value) || undefined })}>
                    {RANKS.map((r, i) => (
                      <option key={r.letter} value={i}>
                        {r.letter} · {r.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <p className="hint">
              {mode === "off" && "Never sold in the market."}
              {mode === "always" && "Always on the market shelf; locked until you reach the rank above."}
            </p>
          </div>

          {/* ---------------- recipe */}
          <RecipeEditor it={it} patch={patch} />

          {!isNew && usedIn.length > 0 && (
            <p className="hint">
              Ingredient in: {usedIn.map((x) => `${x.icon} ${x.name}`).join(", ")}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

function EffectEditor({ it, patch }: { it: ItemDef; patch: (p: Partial<ItemDef>) => void }) {
  const e = it.effect ?? {};
  const set = (p: Partial<NonNullable<ItemDef["effect"]>>) => {
    const next = { ...e, ...p };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (!next[k]) delete next[k];
    patch({ effect: next });
  };
  return (
    <div className="field">
      <label>When used</label>
      <div className="row gap wrap">
        <label className="im-stat">
          <span>Heal HP</span>
          <input type="number" className="num" min={0} value={e.heal ?? 0} onChange={(x) => set({ heal: int(x.target.value) })} />
        </label>
        <label className="im-stat">
          <span>Energy</span>
          <input type="number" className="num" min={0} value={e.energy ?? 0} onChange={(x) => set({ energy: int(x.target.value) })} />
        </label>
        <label className="im-stat">
          <span>Boost</span>
          <select value={e.boost?.kind ?? ""} onChange={(x) => set({ boost: x.target.value ? { mult: 1.5, minutes: 60, ...e.boost, kind: x.target.value as "xp" | "gold" } : undefined })}>
            <option value="">none</option>
            <option value="xp">XP</option>
            <option value="gold">Gold</option>
          </select>
        </label>
        {e.boost && (
          <>
            <label className="im-stat">
              <span>× mult</span>
              <input type="number" className="num" min={1} step={0.25} value={e.boost.mult} onChange={(x) => set({ boost: { ...e.boost!, mult: Math.max(1, Number(x.target.value) || 1) } })} />
            </label>
            <label className="im-stat">
              <span>minutes</span>
              <input type="number" className="num" min={1} value={e.boost.minutes} onChange={(x) => set({ boost: { ...e.boost!, minutes: int(x.target.value, 1) } })} />
            </label>
          </>
        )}
      </div>
    </div>
  );
}

function RecipeEditor({ it, patch }: { it: ItemDef; patch: (p: Partial<ItemDef>) => void }) {
  const r = it.recipe;
  const set = (p: Partial<Recipe>) => patch({ recipe: { ...r!, ...p } });
  const options = ITEM_LIST.filter((x) => x.id !== it.id && !r?.mats[x.id]).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  return (
    <div className="field">
      <label className="toggle" style={{ textTransform: "none", letterSpacing: 0 }}>
        <input type="checkbox" checked={!!r} onChange={(e) => patch({ recipe: e.target.checked ? { qty: 1, gold: 0, mats: {} } : undefined })} />
        <span>⚒️ Craftable</span>
      </label>
      {r && (
        <div className="im-recipe-edit">
          {Object.entries(r.mats).map(([id, n]) => (
            <div key={id} className="row gap">
              <ItemIcon id={id} size={22} />
              <span className="grow">{ITEMS[id]?.name ?? id}{!isLive(id) && <span className="hint warn"> (deleted)</span>}</span>
              <input type="number" className="num" min={1} value={n} onChange={(e) => set({ mats: { ...r.mats, [id]: int(e.target.value, 1) } })} />
              <button
                className="icon-btn"
                title="Remove ingredient"
                onClick={() => {
                  const mats = { ...r.mats };
                  delete mats[id];
                  set({ mats });
                }}
              >
                ✕
              </button>
            </div>
          ))}
          <select value="" onChange={(e) => e.target.value && set({ mats: { ...r.mats, [e.target.value]: 1 } })}>
            <option value="">+ Add ingredient…</option>
            {options.map((x) => (
              <option key={x.id} value={x.id}>
                {x.icon} {x.name} ({KIND_LABEL[x.kind].toLowerCase()})
              </option>
            ))}
          </select>
          <div className="row gap wrap" style={{ marginTop: 8 }}>
            <label className="im-stat">
              <span>Gold cost</span>
              <input type="number" className="num" min={0} value={r.gold} onChange={(e) => set({ gold: int(e.target.value) })} />
            </label>
            <label className="im-stat">
              <span>Makes</span>
              <input type="number" className="num" min={1} value={r.qty} onChange={(e) => set({ qty: int(e.target.value, 1) })} />
            </label>
          </div>
          {!Object.keys(r.mats).length && <p className="hint">No ingredients: it only costs gold.</p>}
        </div>
      )}
    </div>
  );
}

/** Describe what you want; Claude offers a few one-line descriptions to pick from. */
function DescriptionHelper({ it, onPick, onClose }: { it: ItemDef; onPick: (o: DescriptionOption) => void; onClose: () => void }) {
  const { state } = useGame();
  const cfg = aiSettings(state);
  const [idea, setIdea] = useState("");
  const [options, setOptions] = useState<DescriptionOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      setOptions(await suggestDescriptions(cfg, it, idea));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  return (
    <Modal title="Help me write a description" onClose={onClose}>
      <div className="field">
        <label>What should it say?</label>
        <textarea autoFocus rows={3} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="e.g. something funny about a hoodie that makes you want to sleep" />
      </div>
      <button className="btn primary" disabled={busy || !idea.trim() || !claudeReady(cfg)} onClick={go}>
        {busy ? "Claude is thinking…" : options.length ? "Try again" : "OK"}
      </button>
      {!claudeReady(cfg) && <p className="hint warn">Set up Claude in Settings → AI generation first.</p>}
      {err && <p className="hint warn">{err}</p>}
      {options.map((o) => (
        <button key={o.flavour} className="btn ghost" style={{ display: "block", width: "100%", textAlign: "left", marginTop: 8, whiteSpace: "normal" }} onClick={() => (onPick(o), onClose())}>
          {o.flavour}
          {it.kind === "equip" && (
            <span className="hint" style={{ display: "block", marginTop: 4 }}>
              {o.looks} {o.worn}
            </span>
          )}
        </button>
      ))}
    </Modal>
  );
}

/** Click on the item's picture: your own image, an emoji, or one drawn with Claude + ComfyUI. */
function IconPicker({ it, patch, onClose }: { it: ItemDef; patch: (p: Partial<ItemDef>) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"picture" | "emoji" | "ai">("picture");
  const [err, setErr] = useState("");
  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      // stored pictures are PNG, so re-encode whatever came in (and cap the size)
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const name = newImageName("upload");
      await saveAiImage(name, c.toDataURL("image/png").split(",")[1]);
      patch({ img: name });
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That file isn't a picture.");
    }
  };
  return (
    <Modal title="Item icon" onClose={onClose}>
      <Tabs value={tab} onChange={setTab} options={[["picture", "Picture"], ["emoji", "Emoji"], ["ai", "Draw with AI"]]} />
      {tab === "picture" && (
        <div className="field">
          <label>Your own picture</label>
          <input type="file" accept="image/*" onChange={(e) => upload(e.target.files?.[0])} />
          <label style={{ marginTop: 12 }}>Or pick from your gallery</label>
          <GalleryPicker onPick={(img) => (patch({ img }), onClose())} />
        </div>
      )}
      {tab === "emoji" && (
        <div className="field">
          <label>Emoji</label>
          <input autoFocus value={it.icon} maxLength={4} onChange={(e) => patch({ icon: e.target.value, img: undefined })} style={{ width: 70, textAlign: "center", fontSize: 24 }} />
        </div>
      )}
      {tab === "ai" && <AiDraw it={it} patch={patch} />}
      {err && <p className="hint warn">{err}</p>}
    </Modal>
  );
}

/** Left column: the icon; click it to upload, pick an emoji or draw one with AI. */
function IconPanel({ it, patch }: { it: ItemDef; patch: (p: Partial<ItemDef>) => void }) {
  const [picking, setPicking] = useState(false);
  const preview = useAiImage(it.img);
  return (
    <div className="forge-preview">
      <button className="forge-pick" onClick={() => setPicking(true)} title="Change the icon">
        {preview ? <img src={preview} alt="" /> : <span>{it.sprite ? <ItemIcon id={it.id} size={120} /> : <span style={{ fontSize: 72 }}>{it.icon || "＋"}</span>}</span>}
      </button>
      {picking && <IconPicker it={it} patch={patch} onClose={() => setPicking(false)} />}
      {it.img && (
        <button className="btn small ghost" onClick={() => patch({ img: undefined })}>
          Remove picture
        </button>
      )}
    </div>
  );
}

function AiDraw({ it, patch }: { it: ItemDef; patch: (p: Partial<ItemDef>) => void }) {
  const { state } = useGame();
  const cfg = aiSettings(state);
  const comfy = useComfy(cfg.comfyUrl);
  const job = useJob();
  const [desc, setDesc] = useState("");
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState(cfg.iconModel);
  const [step, setStep] = useState<"" | "claude" | "draw">("");
  const [err, setErr] = useState("");
  const ckpt = model || comfy.models.find((m) => familyOf(m) === "sd15") || comfy.models[0] || "";
  const busy = step !== "" || (!!job && !job.done && !job.error);
  const what = it.kind === "equip" ? (it.slot ?? "torso") : it.kind;

  const draw = async (tags: string) => {
    setStep("draw");
    try {
      patch({ img: await generateIcon(state, ckpt, tags) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setStep("");
    }
  };

  const create = async () => {
    setErr("");
    let tags = prompt;
    if (!tags) {
      if (claudeReady(cfg)) {
        setStep("claude");
        try {
          const r = await expandItem(cfg, familyOf(ckpt), what, it.name, desc);
          patch({
            ...(it.name.trim() ? {} : { name: r.name }),
            ...(it.desc.trim() ? {} : { desc: desc.trim() }),
            ...(it.kind === "equip" ? { look: r.look } : {}),
            icon: r.emoji || it.icon,
          });
          setPrompt(r.icon);
          tags = r.icon;
        } catch (e) {
          setErr(e instanceof Error ? e.message : String(e));
          setStep("");
          return;
        }
      } else {
        tags = desc;
        setPrompt(desc);
        if (it.kind === "equip") patch({ look: desc });
      }
    }
    await draw(tags);
  };

  return (
    <div className="col-list">
      {it.img && (
        <button className="btn small" disabled={busy || !comfy.alive || !prompt} onClick={() => draw(prompt)} title={prompt ? "" : "Create once first"}>
          🎲 Redraw
        </button>
      )}
      <div className="field" style={{ width: "100%" }}>
        <label>Describe it</label>
        <textarea rows={3} value={desc} onChange={(e) => (setDesc(e.target.value), setPrompt(""))} placeholder="e.g. an oversized black hoodie with a silver moon print" />
      </div>
      <div className="field" style={{ width: "100%" }}>
        <label>Icon model</label>
        <ModelSelect models={comfy.models} value={ckpt} onChange={setModel} />
      </div>
      <button className="btn primary" style={{ width: "100%" }} disabled={busy || !desc.trim() || !comfy.alive || !ckpt} onClick={create}>
        {step === "claude" ? "Claude is thinking…" : step === "draw" ? "Drawing…" : it.img ? "✨ Recreate" : "✨ Create picture"}
      </button>
      {prompt && (
        <div className="field" style={{ width: "100%" }}>
          <label>Icon prompt</label>
          <textarea rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </div>
      )}
      <JobBar job={job} kind="icon" />
      {err && <p className="hint warn">{err}</p>}
      {comfy.alive === false && <ComfyOffline url={cfg.comfyUrl} launcher={cfg.launcher} />}
    </div>
  );
}

