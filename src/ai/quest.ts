// Claude writes quest notices and runs quests one step at a time. It only returns data;
// the reducer clamps and applies it (see src/quest/rules.ts).
import { z } from "zod";
import { ITEMS, ITEM_LIST, isLive } from "../data/items";
import { MONSTER_LIST } from "../data/monsters";
import { RANKS } from "../data/world";
import { attrLevel, skillLevel } from "../game";
import { MAX_STEPS, QUEST_RANKS, RARITIES } from "../quest/rules";
import type { AiSettings, Companion, CompanionChat, GameState, QuestChoice, QuestEffect, QuestNotice } from "../types";
import { ask } from "./claude";

/** Puts values into a prompt's {placeholders}; unknown ones stay as typed. */
const fill = (text: string, vars: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m));

const LETTERS = RANKS.map((r) => r.letter) as [string, ...string[]];

/** Everything Claude needs to know: the hero, and the quest so far when one is running. Pure. */
export function questContext(s: GameState): string {
  const c = s.character;
  const lines = [
    `HERO: ${c.name}, level ${c.level}, rank ${RANKS[c.rank].letter}, HP ${c.hp}/${c.maxHp}.`,
    `Attributes (id: name level): ${s.attributes.map((a) => `${a.id}: ${a.name} ${attrLevel(c.attrs[a.id] ?? 0).level}`).join(", ")}.`,
    `Skills (id: name level): ${s.skills.map((k) => `${k.id}: ${k.name} ${skillLevel(c.skillXp[k.id] ?? 0).level}`).join(", ")}.`,
    `Equipped: ${gearNames(c.equipment)}.`,
    companionLine(s),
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
    if (st.invite?.answer) lines.push(`${st.invite.name} offered to join: the hero ${st.invite.answer === "accepted" ? "ACCEPTED" : "DECLINED"}.`);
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
    q.steps.some((st) => st.invite) ? "A companion invitation was already offered this quest." : "You may invite one new companion this quest (recruit effect).",
    `Check stats you may use (ids): ${[...s.attributes.map((a) => a.id), ...s.skills.map((k) => k.id)].join(", ")}`,
  );
  return lines.join("\n");
}

const gearNames = (eq: Partial<Record<string, string>>) => Object.values(eq).map((id) => (id && ITEMS[id] ? ITEMS[id].name : "")).filter(Boolean).join(", ") || "nothing";

function companionLine(s: GameState): string {
  const team = s.companions.filter((x) => x.active);
  if (!team.length) return "COMPANIONS: none.";
  return `COMPANIONS travelling with the hero (they talk and act in the story, never help in fights or checks): ${team.map((x) => `${x.name} — ${x.personality} — equipped: ${gearNames(x.equipment)}`).join(" | ")}`;
}

function describeEffect(e: QuestEffect): string {
  switch (e.type) {
    case "hp": return `${e.amount > 0 ? "+" : ""}${e.amount} HP`;
    case "gold": return `+${e.amount} gold`;
    case "xp": return `+${e.amount} XP`;
    case "giveItem": return `gave ${ITEMS[e.itemId]?.name ?? e.itemId} ×${e.qty}`;
    case "createItem": return e.give ? `found new item ${e.item.name}` : `found the recipe for ${e.item.name}`;
    case "fight": return `a fight with ${e.newMonster?.name ?? e.monsterId}`;
    case "recruit": return `${e.recruit.name} offered to join`;
  }
}

// ------------------------------------------------------------ notices

const Notices = z.object({
  notices: z.array(z.object({
    title: z.string().describe("short notice title, like on a guild board"),
    rank: z.enum(LETTERS).describe("quest rank letter"),
    summary: z.string().describe("2-3 plain sentences pinned on the board: the problem and the client"),
    hook: z.string().describe("the situation the quest opens with, for whoever runs it (2-3 sentences)"),
  })).describe("exactly 3 notices"),
});

export async function writeNotices(ai: AiSettings, s: GameState): Promise<Omit<QuestNotice, "id">[]> {
  const top = Math.min(RANKS.length - 1, s.character.rank + 1);
  const r = await ask(
    ai,
    fill(ai.questNoticePrompt, { style: ai.questTone, maxRank: LETTERS[top] }),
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
    type: z.literal("recruit"),
    name: z.string(),
    personality: z.string().describe("2-3 sentences: temperament, manner of speaking, what they want"),
    looks: z.string().describe("1-2 plain sentences on how they look: a person, no clothing"),
    gender: z.string().optional(),
    age: z.number().optional(),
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
    fill(ai.questStepPrompt, { style: ai.questTone, maxSteps: MAX_STEPS }),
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
      if (e.type === "recruit") return { type: "recruit", recruit: { name: e.name, personality: e.personality, looks: e.looks, gender: e.gender, age: e.age } };
      if (e.type === "fight") return { ...e, newMonster: e.newMonster && { ...e.newMonster, drops: e.newMonster.drops.map((d) => [d.itemId, d.chance] as [string, number]) } };
      return e;
    }),
  };
}

// ------------------------------------------------------------ player-written choice

const Judge = z.object({
  check: z.object({ stat: z.string().describe("an attribute or skill id"), difficulty: z.number().describe("on the hero's level scale: 0 trivial, their level = even odds, +3 very hard") })
    .optional().describe("leave out when the action is safe or certain to work"),
});

/** The player typed their own action: Claude decides whether it needs a check. */
export async function judgeChoice(ai: AiSettings, s: GameState, text: string): Promise<QuestChoice> {
  const r = await ask(
    ai,
    `You referee a fantasy quest. The player wrote their own action for the current step. Decide whether it needs an attribute or skill check to succeed. Use the stat that fits best and a fair difficulty; impossible or absurd actions get a very high difficulty. Use only the check stat ids listed.`,
    `${questContext(s)}\n\nThe player's action: "${text}"`,
    Judge,
  );
  return { text, check: r.check };
}

// ------------------------------------------------------------ companion chat

const ChatReply = z.object({ reply: z.string().describe("what the companion says, in character, 1-4 sentences") });

/** The companion's answer to the hero's message, knowing their past together and this chat so far. */
export async function companionReply(ai: AiSettings, s: GameState, comp: Companion, msgs: CompanionChat["msgs"], text: string): Promise<string> {
  const past = (comp.history ?? []).map((h) => `- ${new Date(h.ts).toLocaleDateString()}: ${h.text}`).join("\n") || "- nothing yet";
  // shortcut: only the last 30 lines go to Claude; older chat is forgotten, summarise it if that matters
  const chat = msgs.slice(-30).map((m) => `${m.me ? s.character.name : comp.name}: ${m.text}`).join("\n");
  const r = await ask(
    ai,
    `You are ${comp.name}, a companion of the hero in a light-hearted fantasy RPG habit tracker. Stay in character.
Personality: ${comp.personality}
Looks: ${comp.looks}
Reply as ${comp.name} only: spoken words, optionally with a short action in *asterisks*. Keep it short and natural, refer to your shared past when it fits, never invent big events that aren't listed. No NSFW content.

${questContext({ ...s, activeQuest: null })}${s.activeQuest?.status === "running" ? `\nThe hero is on the quest "${s.activeQuest.notice.title}".` : ""}

WHAT YOU AND THE HERO DID TOGETHER:
${past}
Currently ${comp.active ? "travelling with the hero" : "resting at camp"}. Wearing: ${gearNames(comp.equipment)}.`,
    `${chat ? `Chat so far:\n${chat}\n\n` : ""}${s.character.name}: ${text}`,
    ChatReply,
    1000,
  );
  return r.reply.trim();
}
