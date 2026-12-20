import type { Slot } from "../types";

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export interface ItemStats {
  atk?: number;
  def?: number;
  mag?: number;
  hp?: number;
  crit?: number;
}

export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  kind: "equip" | "consumable" | "material";
  rarity: Rarity;
  /** base gold value; the market sells for a bit more, selling returns 40% */
  price: number;
  desc: string;
  slot?: Slot;
  stats?: ItemStats;
  /** paper-doll piece id from the sprite manifest + palette colour */
  sprite?: { piece: string; color?: string };
  /** what attack animation this weapon uses */
  anim?: "slash" | "thrust" | "spellcast";
  effect?: { heal?: number; qp?: number; boost?: { kind: "xp" | "gold"; mult: number; minutes: number } };
  /** minimum rank index for the item to appear in the market */
  minRank?: number;
  /** how it looks when worn, as image-prompt tags (AI hero) */
  look?: string;
  /** AI-generated icon file (custom items) */
  img?: string;
  /** made by the player (not one of the built-in items) */
  custom?: boolean;
  /** "always": on the market shelf (locked below minRank); "off": never sold. "random" is a legacy value read as "always". */
  market?: MarketMode | "random";
  /** set when the item can be crafted */
  recipe?: Recipe;
  /** how it looks, as written by Claude; pre-fills the icon prompt */
  iconPrompt?: string;
  /** created by Claude during a quest */
  fromQuest?: boolean;
}

export type MarketMode = "off" | "always";

export interface Recipe {
  /** how many one craft makes */
  qty: number;
  gold: number;
  /** ingredient item id -> count */
  mats: Record<string, number>;
}

export const RARITY_COLOR: Record<Rarity, string> = {
  common: "#a8a8a8",
  uncommon: "#6fd39a",
  rare: "#5fa8e0",
  epic: "#b48ae6",
  legendary: "#e9b44c",
};

const list: ItemDef[] = [
  // ---------------------------------------------------------------- weapons
  { id: "dagger", name: "Rusty Dagger", icon: "🗡️", kind: "equip", slot: "weapon", rarity: "common", price: 20, desc: "Better than bare fists. Barely.", stats: { atk: 3 }, sprite: { piece: "wpn_dagger" }, anim: "slash" },
  { id: "spear", name: "Iron Spear", icon: "🔱", kind: "equip", slot: "weapon", rarity: "uncommon", price: 90, desc: "Long reach, steady hands.", stats: { atk: 6, crit: 3 }, sprite: { piece: "wpn_spear" }, anim: "thrust" },
  { id: "staff", name: "Oak Staff", icon: "🔮", kind: "equip", slot: "weapon", rarity: "uncommon", price: 90, desc: "Channels focus into arcane bolts.", stats: { atk: 2, mag: 7 }, sprite: { piece: "wpn_staff" }, anim: "spellcast" },
  { id: "mace", name: "Spiked Mace", icon: "🔨", kind: "equip", slot: "weapon", rarity: "uncommon", price: 110, desc: "Subtlety is overrated.", stats: { atk: 8, def: 1 }, sprite: { piece: "wpn_mace" }, anim: "slash", minRank: 1 },
  { id: "longsword", name: "Steel Longsword", icon: "⚔️", kind: "equip", slot: "weapon", rarity: "rare", price: 240, desc: "A proper blade for a proper adventurer.", stats: { atk: 12, crit: 5 }, sprite: { piece: "wpn_longsword" }, anim: "slash", minRank: 2 },
  { id: "archstaff", name: "Staff of Clarity", icon: "🔮", kind: "equip", slot: "weapon", rarity: "epic", price: 520, desc: "Hums when you are about to procrastinate.", stats: { atk: 4, mag: 16, crit: 4 }, sprite: { piece: "wpn_staff" }, anim: "spellcast", minRank: 3 },
  { id: "herosword", name: "Blade of Momentum", icon: "⚔️", kind: "equip", slot: "weapon", rarity: "legendary", price: 1200, desc: "Grows sharper with every streak.", stats: { atk: 22, crit: 10 }, sprite: { piece: "wpn_longsword" }, anim: "slash", minRank: 5 },

  // ---------------------------------------------------------------- off-hand
  { id: "buckler", name: "Wooden Buckler", icon: "🛡️", kind: "equip", slot: "offhand", rarity: "common", price: 40, desc: "Splinters, mostly.", stats: { def: 2 }, sprite: { piece: "shield_round_brown" } },
  { id: "silverbuckler", name: "Silver Buckler", icon: "🛡️", kind: "equip", slot: "offhand", rarity: "uncommon", price: 130, desc: "Polished enough to see your progress in.", stats: { def: 4 }, sprite: { piece: "shield_round_silver" }, minRank: 1 },
  { id: "spartan", name: "Phalanx Shield", icon: "🛡️", kind: "equip", slot: "offhand", rarity: "rare", price: 280, desc: "Hold the line.", stats: { def: 7, hp: 10 }, sprite: { piece: "shield_spartan" }, minRank: 2 },
  { id: "aegis", name: "Golden Aegis", icon: "🛡️", kind: "equip", slot: "offhand", rarity: "epic", price: 600, desc: "Nothing gets through. Not even excuses.", stats: { def: 11, hp: 20 }, sprite: { piece: "shield_round_gold" }, minRank: 4 },

  // ---------------------------------------------------------------- head
  { id: "hood", name: "Traveler's Hood", icon: "🧥", kind: "equip", slot: "head", rarity: "common", price: 35, desc: "Keeps the rain and the doubts off.", stats: { def: 1, crit: 2 }, sprite: { piece: "hat_hood", color: "forest" } },
  { id: "bandana", name: "Crimson Bandana", icon: "🎀", kind: "equip", slot: "head", rarity: "common", price: 45, desc: "Instantly +10 confidence.", stats: { crit: 4 }, sprite: { piece: "hat_bandana", color: "red" } },
  { id: "barbuta", name: "Iron Barbuta", icon: "⛑️", kind: "equip", slot: "head", rarity: "uncommon", price: 120, desc: "A sturdy open-faced helm.", stats: { def: 3 }, sprite: { piece: "hat_barbuta", color: "iron" }, minRank: 1 },
  { id: "wizardhat", name: "Scholar's Hat", icon: "🎩", kind: "equip", slot: "head", rarity: "rare", price: 220, desc: "Pointy. Wise. Slightly itchy.", stats: { mag: 5, def: 1 }, sprite: { piece: "hat_wizard" }, minRank: 2 },
  { id: "greathelm", name: "Steel Greathelm", icon: "⛑️", kind: "equip", slot: "head", rarity: "rare", price: 260, desc: "You can't see your phone through it.", stats: { def: 6, hp: 5 }, sprite: { piece: "hat_greathelm", color: "steel" }, minRank: 2 },
  { id: "goldhelm", name: "Gilded Greathelm", icon: "⛑️", kind: "equip", slot: "head", rarity: "epic", price: 540, desc: "Shines like a 30-day streak.", stats: { def: 9, hp: 10 }, sprite: { piece: "hat_greathelm", color: "gold" }, minRank: 4 },
  { id: "crown", name: "Crown of Resolve", icon: "👑", kind: "equip", slot: "head", rarity: "legendary", price: 1500, desc: "Only the disciplined may wear it.", stats: { atk: 4, def: 4, mag: 4, hp: 15, crit: 4 }, sprite: { piece: "hat_crown" }, minRank: 6 },

  // ---------------------------------------------------------------- torso
  { id: "shirt", name: "Linen Shirt", icon: "👕", kind: "equip", slot: "torso", rarity: "common", price: 15, desc: "Freshly washed, mostly.", stats: {}, sprite: { piece: "torso_shirt", color: "white" } },
  { id: "tunic", name: "Azure Tunic", icon: "👕", kind: "equip", slot: "torso", rarity: "common", price: 40, desc: "Comfortable and confident.", stats: { hp: 5 }, sprite: { piece: "torso_shirt", color: "blue" } },
  { id: "leather", name: "Leather Armor", icon: "🦺", kind: "equip", slot: "torso", rarity: "uncommon", price: 120, desc: "Supple and protective.", stats: { def: 3, hp: 5 }, sprite: { piece: "torso_leather", color: "leather" } },
  { id: "chainmail", name: "Iron Chainmail", icon: "⛓️", kind: "equip", slot: "torso", rarity: "rare", price: 250, desc: "Clinks reassuringly.", stats: { def: 6, hp: 10 }, sprite: { piece: "torso_chain", color: "iron" }, minRank: 2 },
  { id: "plate", name: "Steel Plate", icon: "🛡️", kind: "equip", slot: "torso", rarity: "epic", price: 520, desc: "Heavy, but so is your ambition.", stats: { def: 10, hp: 15 }, sprite: { piece: "torso_plate", color: "steel" }, minRank: 3 },
  { id: "goldplate", name: "Sunforged Plate", icon: "🛡️", kind: "equip", slot: "torso", rarity: "legendary", price: 1400, desc: "Forged from finished to-dos.", stats: { def: 15, hp: 30 }, sprite: { piece: "torso_plate", color: "gold" }, minRank: 5 },

  // ---------------------------------------------------------------- legs
  { id: "pants", name: "Linen Trousers", icon: "👖", kind: "equip", slot: "legs", rarity: "common", price: 15, desc: "Pockets included.", stats: {}, sprite: { piece: "legs_pants", color: "brown" } },
  { id: "darkpants", name: "Ranger Trousers", icon: "👖", kind: "equip", slot: "legs", rarity: "common", price: 40, desc: "Blend into any forest.", stats: { def: 1 }, sprite: { piece: "legs_pants", color: "forest" } },
  { id: "greaves", name: "Steel Greaves", icon: "🦵", kind: "equip", slot: "legs", rarity: "rare", price: 200, desc: "Your knees thank you.", stats: { def: 3, hp: 5 }, sprite: { piece: "legs_plate", color: "steel" }, minRank: 2 },
  { id: "goldgreaves", name: "Gilded Greaves", icon: "🦵", kind: "equip", slot: "legs", rarity: "epic", price: 480, desc: "Fashionably invincible.", stats: { def: 5, hp: 10 }, sprite: { piece: "legs_plate", color: "gold" }, minRank: 4 },

  // ---------------------------------------------------------------- feet
  { id: "shoes", name: "Worn Shoes", icon: "👞", kind: "equip", slot: "feet", rarity: "common", price: 10, desc: "They've walked a long way.", stats: {}, sprite: { piece: "feet_shoes", color: "brown" } },
  { id: "boots", name: "Leather Boots", icon: "🥾", kind: "equip", slot: "feet", rarity: "uncommon", price: 80, desc: "Made for walking the extra mile.", stats: { def: 1, crit: 2 }, sprite: { piece: "feet_boots", color: "leather" } },
  { id: "sabatons", name: "Steel Sabatons", icon: "🥾", kind: "equip", slot: "feet", rarity: "rare", price: 190, desc: "Stomp out bad habits.", stats: { def: 3 }, sprite: { piece: "feet_plate", color: "steel" }, minRank: 2 },

  // ---------------------------------------------------------------- consumables
  { id: "potion", name: "Health Potion", icon: "🧪", kind: "consumable", rarity: "common", price: 25, desc: "Restores 20 HP.", effect: { heal: 20 } },
  { id: "bigpotion", name: "Greater Health Potion", icon: "🍷", kind: "consumable", rarity: "uncommon", price: 60, desc: "Restores 50 HP.", effect: { heal: 50 }, minRank: 1 },
  { id: "tonic", name: "Quest Scroll", icon: "📜", kind: "consumable", rarity: "common", price: 40, desc: "Grants 3 Quest Points.", effect: { qp: 3 } },
  { id: "scroll", name: "Scholar's Draught", icon: "📜", kind: "consumable", rarity: "uncommon", price: 90, desc: "+50% XP for 1 hour.", effect: { boost: { kind: "xp", mult: 1.5, minutes: 60 } } },
  { id: "luckycoin", name: "Lucky Coin", icon: "🍀", kind: "consumable", rarity: "uncommon", price: 90, desc: "+50% gold for 1 hour.", effect: { boost: { kind: "gold", mult: 1.5, minutes: 60 } } },
  { id: "elixir", name: "Elixir of Ambition", icon: "⚗️", kind: "consumable", rarity: "rare", price: 220, desc: "+100% XP for 2 hours.", effect: { boost: { kind: "xp", mult: 2, minutes: 120 } }, minRank: 2 },

  // ---------------------------------------------------------------- materials
  { id: "dust", name: "Habit Dust", icon: "✨", kind: "material", rarity: "common", price: 6, desc: "Shed by every finished task." },
  { id: "cloth", name: "Cloth Bolt", icon: "🧶", kind: "material", rarity: "common", price: 8, desc: "Good for tailoring." },
  { id: "hide", name: "Tough Hide", icon: "🧤", kind: "material", rarity: "common", price: 10, desc: "Dropped by beasts." },
  { id: "ore", name: "Iron Ore", icon: "🔩", kind: "material", rarity: "uncommon", price: 14, desc: "Smelts into weapons and armor." },
  { id: "fang", name: "Monster Fang", icon: "🦷", kind: "material", rarity: "uncommon", price: 16, desc: "Sharp. Very sharp." },
  { id: "crystal", name: "Focus Crystal", icon: "💎", kind: "material", rarity: "rare", price: 40, desc: "Crystallised concentration." },
  { id: "scale", name: "Drake Scale", icon: "🐲", kind: "material", rarity: "epic", price: 90, desc: "Warm to the touch." },
  { id: "goldbar", name: "Gold Ingot", icon: "🥇", kind: "material", rarity: "rare", price: 60, desc: "For gilding things that deserve it." },
];

const BASE_RECIPES: Record<string, Recipe> = {
  potion: { qty: 2, gold: 5, mats: { dust: 3 } },
  tonic: { qty: 1, gold: 10, mats: { dust: 4, crystal: 1 } },
  scroll: { qty: 1, gold: 20, mats: { dust: 6, crystal: 1 } },
  bigpotion: { qty: 1, gold: 15, mats: { potion: 2, fang: 1 } },
  hood: { qty: 1, gold: 10, mats: { cloth: 3 } },
  tunic: { qty: 1, gold: 10, mats: { cloth: 4 } },
  boots: { qty: 1, gold: 20, mats: { hide: 4 } },
  leather: { qty: 1, gold: 30, mats: { hide: 6, cloth: 2 } },
  spear: { qty: 1, gold: 30, mats: { ore: 4, hide: 2 } },
  staff: { qty: 1, gold: 30, mats: { crystal: 2, dust: 5 } },
  barbuta: { qty: 1, gold: 40, mats: { ore: 5 } },
  chainmail: { qty: 1, gold: 80, mats: { ore: 10, hide: 3 } },
  longsword: { qty: 1, gold: 100, mats: { ore: 8, fang: 4, crystal: 1 } },
  greaves: { qty: 1, gold: 60, mats: { ore: 7 } },
  goldhelm: { qty: 1, gold: 150, mats: { goldbar: 3, ore: 6 } },
  aegis: { qty: 1, gold: 200, mats: { goldbar: 4, scale: 2 } },
  goldplate: { qty: 1, gold: 400, mats: { goldbar: 6, scale: 4, crystal: 3 } },
};
for (const it of list) if (BASE_RECIPES[it.id]) it.recipe = BASE_RECIPES[it.id];

/** The built-in items as shipped, before any of the player's edits. */
const BASE: Record<string, ItemDef> = Object.fromEntries(list.map((i) => [i.id, i]));
/** The built-in items as shipped (the reference for capping what quests create). */
export const BUILT_IN_ITEMS: readonly ItemDef[] = list;
export const isBuiltIn = (id: string) => id in BASE;
export const baseItem = (id: string): ItemDef | undefined => BASE[id];

/**
 * Every item the game knows, by id. Deleted built-ins stay in here so old
 * references (bosses, monster drops) still render; use ITEM_LIST or isLive()
 * for what actually exists in the player's world.
 */
export const ITEMS: Record<string, ItemDef> = { ...BASE };
/** The player's item catalog: built-ins (as edited) plus their own items, minus deleted ones. */
export const ITEM_LIST: ItemDef[] = [...list];
const deleted = new Set<string>();
export const isLive = (id: string) => !!ITEMS[id] && !deleted.has(id);

/**
 * Rebuilds the catalog from the save: `overrides` holds the player's own items
 * and their edited copies of built-ins (same id), `removed` the deleted built-ins.
 */
export function applyCatalog(overrides: ItemDef[] | undefined, removed: string[] | undefined) {
  for (const k of Object.keys(ITEMS)) delete ITEMS[k];
  Object.assign(ITEMS, BASE);
  for (const it of overrides ?? []) ITEMS[it.id] = it;
  deleted.clear();
  for (const id of removed ?? []) if (BASE[id]) deleted.add(id);
  ITEM_LIST.length = 0;
  ITEM_LIST.push(...Object.values(ITEMS).filter((i) => !deleted.has(i.id)));
}

/** How an item is sold; items without a setting keep the old rule (built-ins sell, legendaries and player items don't). */
export const marketMode = (it: ItemDef): MarketMode => (it.market ? (it.market === "off" ? "off" : "always") : it.custom || it.rarity === "legendary" ? "off" : "always");

/** Everything the market sells, rank-locked ones included. */
export const marketItems = () => ITEM_LIST.filter((i) => marketMode(i) === "always");

/** Items that can be crafted, with a recipe whose ingredients all still exist. */
export const craftable = () => ITEM_LIST.filter((i) => i.recipe && Object.keys(i.recipe.mats).every(isLive));

export function statLine(it: ItemDef) {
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

export const STARTER_EQUIPMENT = { weapon: "dagger", torso: "shirt", legs: "pants", feet: "shoes" } as const;
