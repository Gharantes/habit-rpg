// Claude writes quest notices and runs quests one step at a time. It only returns data;
// the reducer clamps and applies it (see src/quest/rules.ts).
import { z } from "zod";
import { ITEMS, ITEM_LIST, isLive } from "../data/items";
import { MONSTER_LIST } from "../data/monsters";
import { RANKS } from "../data/world";
import { attrLevel, skillLevel } from "../game";
import { MAX_STEPS, QUEST_RANKS, RARITIES } from "../quest/rules";
import type { AiSettings, GameState, QuestChoice, QuestEffect, QuestNotice } from "../types";
import { ask } from "./claude";

const LETTERS = RANKS.map((r) => r.letter) as [string, ...string[]];

/** Everything Claude needs to know: the hero, and the quest so far when one is running. Pure. */
export function questContext(s: GameState): string {
  const c = s.character;
  const lines = [
    `HERO: ${c.name}, level ${c.level}, rank ${RANKS[c.rank].letter}, HP ${c.hp}/${c.maxHp}.`,
    `Attributes (id: name level): ${s.attributes.map((a) => `${a.id}: ${a.name} ${attrLevel(c.attrs[a.id] ?? 0).level}`).join(", ")}.`,
    `Skills (id: name level): ${s.skills.map((k) => `${k.id}: ${k.name} ${skillLevel(c.skillXp[k.id] ?? 0).level}`).join(", ")}.`,
    `Equipped: ${Object.values(c.equipment).map((id) => (id && ITEMS[id] ? ITEMS[id].name : "")).filter(Boolean).join(", ") || "nothing"}.`,
  ];
  const q = s.activeQuest;
  if (!q) return lines.join("\n");
  const r = QUEST_RANKS[q.notice.rank];
  const statName = (id: string) => s.attributes.find((a) => a.id === id)?.name ?? s.skills.find((k) => k.id === id)?.name ?? id;
  lines.push(
    "",
    `QUEST (rank ${RANKS[q.notice.rank].letter}): ${q.notice.title}`,
    `Notice: ${q.notice.summary}`,
    `Opening: ${q.notice.hook}`,
  );
  q.steps.forEach((st, i) => {
    lines.push("", `STEP ${i + 1}: ${st.narration}`);
    if (st.effects.length) lines.push(`Effects applied: ${st.effects.map(describeEffect).join("; ")}`);
    if (st.fight?.result) lines.push(`Fight result: the hero ${st.fight.result === "won" ? "WON" : st.fight.result === "fled" ? "FLED" : "LOST (and took 5 damage)"}.`);
    if (st.picked !== undefined) lines.push(`The hero chose: "${st.choices[st.picked]?.text}"`);
    if (st.roll) lines.push(`${statName(st.roll.stat)} check: ${st.roll.chance}% chance, rolled ${st.roll.roll}: ${st.roll.passed ? "PASSED" : "FAILED"}`);
  });
  const next = q.steps.length + 1;
  lines.push(
    "",
    `This is step ${next} of at most ${MAX_STEPS}.${next >= MAX_STEPS ? " This step MUST end the quest." : ""}`,
    `Bonus budget left for this quest: ${r.bonusGold - q.bonusGold} gold, ${r.bonusXp - q.bonusXp} XP. Item rarity up to ${r.maxRarity}; ${r.maxItems - (q.items ?? 0)} item reward(s) left (gifts, new items and recipes each count).`,
    `Monsters that fit this quest (id · name · level · what it is): ${
      MONSTER_LIST.filter((m) => m.level >= r.minLevel && m.level <= r.maxLevel).map((m) => `${m.id} · ${m.name} · Lv ${m.level} · ${m.desc ?? ""}`).join(" | ") || "none"
    }`,
    `New monsters must be level ${r.minLevel}-${r.maxLevel}.`,
    `Items you may give (id · name · rarity · kind): ${ITEM_LIST.filter((i) => isLive(i.id) && RARITIES.indexOf(i.rarity) <= RARITIES.indexOf(r.maxRarity)).map((i) => `${i.id} · ${i.name} · ${i.rarity} · ${i.kind}`).join(" | ")}`,
    `Check stats you may use (ids): ${[...s.attributes.map((a) => a.id), ...s.skills.map((k) => k.id)].join(", ")}`,
  );
  return lines.join("\n");
}

function describeEffect(e: QuestEffect): string {
  switch (e.type) {
    case "hp": return `${e.amount > 0 ? "+" : ""}${e.amount} HP`;
    case "gold": return `+${e.amount} gold`;
    case "xp": return `+${e.amount} XP`;
    case "giveItem": return `gave ${ITEMS[e.itemId]?.name ?? e.itemId} ×${e.qty}`;
    case "createItem": return e.give ? `found new item ${e.item.name}` : `found the recipe for ${e.item.name}`;
    case "fight": return `a fight with ${e.newMonster?.name ?? e.monsterId}`;
  }
}

// ------------------------------------------------------------ notices

const Notices = z.object({
  notices: z.array(z.object({
    title: z.string().describe("short notice title, like on a guild board"),
    rank: z.enum(LETTERS).describe("quest rank letter"),
    summary: z.string().describe("1-2 sentences pinned on the board: the job and the client"),
    hook: z.string().describe("the situation the quest opens with, for whoever runs it (2-3 sentences)"),
  })).describe("exactly 3 notices"),
});

const TONE = "a light-hearted isekai adventurers' guild: warm, a little funny, never grim or gory. No NSFW content.";

export async function writeNotices(ai: AiSettings, s: GameState): Promise<Omit<QuestNotice, "id">[]> {
  const top = Math.min(RANKS.length - 1, s.character.rank + 1);
  const r = await ask(
    ai,
    `You write quest notices for the guild board of a habit-tracker RPG, in the style of ${TONE}
Write 3 varied notices (different kinds of jobs: hunting, investigating, escorting, retrieving, odd requests). Ranks go from F (easy errands) to S (legendary). Use ranks from F up to ${LETTERS[top]}, mostly around the hero's own rank.`,
    `${questContext({ ...s, activeQuest: null })}\n\nAlready on the board: ${s.questBoard.map((n) => n.title).join(", ") || "nothing"}. Don't repeat them.`,
    Notices,
  );
  return r.notices.slice(0, 3).map((n) => ({ title: n.title, summary: n.summary, hook: n.hook, rank: Math.min(top, Math.max(0, LETTERS.indexOf(n.rank))) }));
}

// ------------------------------------------------------------ steps

const Stats = z.object({ atk: z.number().optional(), def: z.number().optional(), mag: z.number().optional(), hp: z.number().optional(), crit: z.number().optional() });
const Effect = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hp"), amount: z.number().describe("negative = damage") }),
  z.object({ type: z.literal("gold"), amount: z.number() }),
  z.object({ type: z.literal("xp"), amount: z.number() }),
  z.object({ type: z.literal("giveItem"), itemId: z.string().describe("an id from the item list"), qty: z.number() }),
  z.object({
    type: z.literal("createItem"),
    item: z.object({
      name: z.string(),
      emoji: z.string().describe("one emoji, Windows 10 compatible"),
      kind: z.enum(["equip", "consumable", "material"]),
      slot: z.enum(["head", "torso", "legs", "feet", "weapon", "offhand"]).optional().describe("equipment only"),
      rarity: z.enum(["common", "uncommon", "rare", "epic", "legendary"]),
      desc: z.string().describe("one line of flavour text"),
      stats: Stats.optional().describe("equipment only"),
      iconPrompt: z.string().describe("1-2 sentences: how the object looks as a game icon, the object alone, no background"),
    }),
    give: z.boolean().describe("true: the hero gets one now. false: the hero only learns how to craft it (needs a recipe)"),
    recipe: z.object({ gold: z.number(), mats: z.array(z.object({ itemId: z.string(), qty: z.number() })).describe("ingredients, ids from the item list") }).optional(),
  }),
  z.object({
    type: z.literal("fight"),
    monsterId: z.string().optional().describe("an id from the monster list; leave out to create a new monster"),
    newMonster: z.object({
      name: z.string(), emoji: z.string(), level: z.number(), hp: z.number(), atk: z.number(), def: z.number(), xp: z.number(), gold: z.number(),
      desc: z.string().describe("one line: what it is"),
      iconPrompt: z.string().describe("1-2 sentences: how the creature looks, the creature alone, full body, no background"),
      drops: z.array(z.object({ itemId: z.string(), chance: z.number().describe("0 to 1") })),
    }).optional(),
  }),
]);
const Step = z.object({
  narration: z.string().describe("what happens now, second person, 1-3 short paragraphs"),
  effects: z.array(Effect).describe("what happens to the hero in this step; often empty"),
  choices: z.array(z.object({
    text: z.string(),
    check: z.object({ stat: z.string().describe("an attribute or skill id"), difficulty: z.number().describe("on the hero's level scale: 0 trivial, their level = even odds, +3 very hard") }).optional(),
  })).describe("2-4 choices; empty when the quest ends or a fight starts"),
  end: z.enum(["won", "failed"]).optional().describe("set only when the quest is over"),
});

export type StepReply = { narration: string; effects: QuestEffect[]; choices: QuestChoice[]; end?: "won" | "failed" };

export async function nextStep(ai: AiSettings, s: GameState): Promise<StepReply> {
  const r = await ask(
    ai,
    `You are the narrator of a text-adventure quest in a habit-tracker RPG, in the style of ${TONE}
Each reply is ONE step: narrate what happens, apply effects, and offer 2-4 choices. A quest lasts 5-${MAX_STEPS} steps and ends in success ("won") or failure ("failed").
- Choices may carry a check on one of the listed attribute/skill ids. The game rolls it; you get the result next step. Make outcomes matter: a failed sneak can start a fight that could have been avoided, a failed climb can cost HP, a sharp investigation can find extra gold or an item.
- To start a fight, add a "fight" effect and no choices; you'll get the result next step. Prefer monsters from the list; create a new one only when the story needs it.
- Rewards should fit what happened and stay within the stated budget and rarity. You may give listed items, create new equipment or items, or let the hero find a recipe (createItem with give=false and a recipe of listed ingredients).
- Every new item or monster needs an iconPrompt.
- Keep it moving; don't repeat earlier narration.`,
    questContext(s),
    Step,
    8000,
  );
  return {
    narration: r.narration,
    choices: r.choices.slice(0, 4),
    end: r.end,
    effects: r.effects.map((e): QuestEffect => {
      if (e.type === "createItem") return { ...e, recipe: e.recipe && { gold: e.recipe.gold, mats: Object.fromEntries(e.recipe.mats.map((m) => [m.itemId, m.qty])) } };
      if (e.type === "fight") return { ...e, newMonster: e.newMonster && { ...e.newMonster, drops: e.newMonster.drops.map((d) => [d.itemId, d.chance] as [string, number]) } };
      return e;
    }),
  };
}
