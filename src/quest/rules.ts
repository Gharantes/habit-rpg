// Quest rules: costs and caps per rank, check odds, and clamping whatever Claude asks for.
import { BUILT_IN_ITEMS, ITEMS, isLive, type ItemStats, type Rarity } from "../data/items";
import { BUILT_IN_MONSTERS, MONSTERS } from "../data/monsters";
import { attrLevel, skillLevel } from "../game";
import type { ActiveQuest, GameState, NewMonsterSpec, QuestEffect } from "../types";

export const RARITIES: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];

export interface QuestRank {
  /** quest points to take the quest */
  cost: number;
  /** most bonus gold / XP Claude may hand out over one quest */
  bonusGold: number;
  bonusXp: number;
  maxRarity: Rarity;
  minLevel: number;
  maxLevel: number;
  /** most item effects (gifts, new items, recipes) over one quest */
  maxItems: number;
  /** granted on success */
  baseXp: number;
  baseGold: number;
}

const row = (cost: number, bonusGold: number, bonusXp: number, maxRarity: Rarity, minLevel: number, maxLevel: number, i: number): QuestRank => ({
  cost, bonusGold, bonusXp, maxRarity, minLevel, maxLevel, maxItems: [1, 2, 2, 3, 3, 4, 4][i], baseXp: 20 * 2 ** i, baseGold: 15 * 2 ** i,
});

/** Index = rank (F = 0 … S = 6). Tune the numbers here. */
export const QUEST_RANKS: QuestRank[] = [
  row(2, 30, 40, "common", 1, 4, 0),
  row(4, 60, 80, "uncommon", 3, 8, 1),
  row(7, 120, 160, "uncommon", 6, 12, 2),
  row(11, 220, 300, "rare", 10, 18, 3),
  row(16, 400, 550, "epic", 16, 26, 4),
  row(22, 700, 900, "epic", 24, 34, 5),
  row(30, 1200, 1500, "legendary", 32, 99, 6),
];

export const MAX_STEPS = 8;
/** most copies of one item a single effect can give */
const MAX_QTY = 3;

export const checkChance = (statLevel: number, difficulty: number) => Math.max(5, Math.min(95, 50 + 10 * (statLevel - difficulty)));

/** An attribute or skill by id, with the hero's current level in it. */
export function statLevelOf(s: GameState, statId: string): { name: string; level: number } | null {
  const a = s.attributes.find((x) => x.id === statId);
  if (a) return { name: a.name, level: attrLevel(s.character.attrs[a.id] ?? 0).level };
  const k = s.skills.find((x) => x.id === statId);
  if (k) return { name: k.name, level: skillLevel(s.character.skillXp[k.id] ?? 0).level };
  return null;
}

const STAT_KEYS = ["atk", "def", "mag", "hp", "crit"] as const;
const rarityAt = (r: Rarity) => RARITIES.indexOf(r);

/** 1.2× the best built-in equipment of this rarity, per stat. */
export function itemStatCap(rarity: Rarity): Required<ItemStats> {
  const pool = BUILT_IN_ITEMS.filter((i) => i.kind === "equip" && i.rarity === rarity);
  return Object.fromEntries(STAT_KEYS.map((k) => [k, Math.round(1.2 * Math.max(0, ...pool.map((i) => i.stats?.[k] ?? 0)))])) as Required<ItemStats>;
}

/** 1.2× the strongest built-in monster in this rank's level range, per stat. */
export function monsterCap(rank: number) {
  const r = QUEST_RANKS[rank];
  const pool = BUILT_IN_MONSTERS.filter((m) => m.level >= r.minLevel && m.level <= r.maxLevel);
  const cap = (k: "hp" | "atk" | "def" | "xp" | "gold") => Math.round(1.2 * Math.max(1, ...pool.map((m) => m[k])));
  return { hp: cap("hp"), atk: cap("atk"), def: cap("def"), xp: cap("xp"), gold: cap("gold") };
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));

/** Keeps only what the game allows for this quest, trimmed to its caps. Unknown ids are dropped. */
export function clampEffects(s: GameState, q: ActiveQuest, effects: QuestEffect[]): QuestEffect[] {
  const r = QUEST_RANKS[q.notice.rank];
  const maxR = rarityAt(r.maxRarity);
  let gold = r.bonusGold - q.bonusGold;
  let xp = r.bonusXp - q.bonusXp;
  let hp = s.character.hp;
  let fought = false;
  let items = r.maxItems - (q.items ?? 0);
  let invited = q.steps.some((st) => st.invite);
  const out: QuestEffect[] = [];
  for (const e of effects) {
    switch (e.type) {
      case "hp": {
        const amount = clamp(e.amount, -(hp - 1), s.character.maxHp - hp);
        if (amount) out.push({ type: "hp", amount });
        hp += amount;
        break;
      }
      case "gold": {
        const amount = clamp(e.amount, 0, gold);
        if (amount > 0) out.push({ type: "gold", amount });
        gold -= amount;
        break;
      }
      case "xp": {
        const amount = clamp(e.amount, 0, xp);
        if (amount > 0) out.push({ type: "xp", amount });
        xp -= amount;
        break;
      }
      case "giveItem":
        if (items > 0 && isLive(e.itemId) && rarityAt(ITEMS[e.itemId].rarity) <= maxR) {
          out.push({ type: "giveItem", itemId: e.itemId, qty: clamp(e.qty, 1, MAX_QTY) });
          items--;
        }
        break;
      case "createItem": {
        if (items <= 0) break;
        items--;
        const it = e.item;
        const rarity = RARITIES[Math.min(Math.max(0, rarityAt(it.rarity)), maxR)];
        const item = { ...it, rarity };
        if (it.kind === "equip") {
          const cap = itemStatCap(rarity);
          item.slot ??= "torso";
          item.stats = Object.fromEntries(STAT_KEYS.filter((k) => it.stats?.[k]).map((k) => [k, clamp(it.stats![k]!, 0, cap[k])]).filter(([, v]) => v));
        } else {
          delete item.slot;
          delete item.stats;
        }
        const recipeOk = e.recipe && Object.keys(e.recipe.mats).every(isLive);
        const recipe = recipeOk ? { gold: clamp(e.recipe!.gold, 0, 10_000), mats: Object.fromEntries(Object.entries(e.recipe!.mats).map(([id, n]) => [id, clamp(n, 1, 99)])) } : undefined;
        out.push(recipe ? { type: "createItem", item, give: !!e.give, recipe } : { type: "createItem", item, give: !!e.give });
        break;
      }
      case "recruit": {
        const cut = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
        const rc = { ...e.recruit, name: cut(e.recruit.name, 40), personality: cut(e.recruit.personality, 600), looks: cut(e.recruit.looks, 600) };
        if (invited || !rc.name) break;
        invited = true;
        out.push({ type: "recruit", recruit: rc });
        break;
      }
      case "fight": {
        if (fought) break;
        const m = e.monsterId ? MONSTERS[e.monsterId] : undefined;
        if (m && m.level >= r.minLevel && m.level <= r.maxLevel) {
          out.push({ type: "fight", monsterId: m.id });
          fought = true;
        } else if (!e.monsterId && e.newMonster) {
          out.push({ type: "fight", newMonster: clampMonster(e.newMonster, q.notice.rank) });
          fought = true;
        }
        break;
      }
    }
  }
  // an invite next to a fight would be skipped by the fight flow and lost
  return fought ? out.filter((e) => e.type !== "recruit") : out;
}

function clampMonster(m: NewMonsterSpec, rank: number): NewMonsterSpec {
  const r = QUEST_RANKS[rank];
  const cap = monsterCap(rank);
  return {
    ...m,
    level: clamp(m.level, r.minLevel, r.maxLevel),
    hp: clamp(m.hp, 1, cap.hp),
    atk: clamp(m.atk, 0, cap.atk),
    def: clamp(m.def, 0, cap.def),
    xp: clamp(m.xp, 0, cap.xp),
    gold: clamp(m.gold, 0, cap.gold),
    drops: m.drops.filter(([id]) => isLive(id) && rarityAt(ITEMS[id].rarity) <= rarityAt(r.maxRarity)).map(([id, p]) => [id, Math.max(0.01, Math.min(1, Number(p) || 0))]),
  };
}
