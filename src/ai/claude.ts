// Claude turns the player's plain-language descriptions into image prompts,
// and combines the hero + equipped gear into one prompt using fixed rules.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "../storage";
import type { AiSettings, Slot } from "../types";
import type { Family } from "./profiles";

export const CLAUDE_MODELS: [string, string][] = [
  ["claude-opus-5-5", "Claude Opus 5.5 (best)"],
  ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
  ["claude-haiku-5-5", "Claude Haiku 5.5 (cheapest)"],
];

const STYLE_GUIDE: Record<Family, string> = {
  animagine: "Danbooru-style comma-separated tags (e.g. '1boy, white hair, blue eyes, black coat'). Use underscores-free plain tags.",
  illustrious: "Danbooru-style comma-separated tags (e.g. '1boy, white hair, blue eyes, black coat').",
  pony: "Danbooru-style comma-separated tags (e.g. '1boy, white hair, blue eyes, black coat').",
  sdxl: "short comma-separated descriptive phrases (e.g. 'young man, white spiky hair, blue eyes, black winter coat').",
  sd15: "short comma-separated descriptive phrases (e.g. 'young man, white spiky hair, blue eyes, black winter coat').",
};

/** Can Claude be asked at all with these settings? (Subscription mode is checked when it runs.) */
export const claudeReady = (ai: AiSettings) => (ai.claudeVia ?? "code") === "code" || !!ai.claudeKey;

/** Pulls the JSON object out of a text reply (tolerates code fences or a sentence around it). */
function jsonFrom(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Claude didn't answer with JSON. Try again.");
  return JSON.parse(body.slice(start, end + 1));
}

/** Claude Code headless (your Claude subscription), via the Rust side. */
async function askViaClaudeCode<T extends z.ZodType>(ai: AiSettings, system: string, user: string, schema: T): Promise<z.infer<T>> {
  if (!inTauri) throw new Error("Using your Claude subscription only works in the desktop app.");
  const shape = JSON.stringify(z.toJSONSchema(schema));
  const reply = await invoke<string>("claude_code", {
    system: `${system}\n\nReply with ONLY a JSON object matching this JSON Schema, no other text:\n${shape}`,
    prompt: user,
    model: ai.claudeModel || "",
  });
  const parsed = schema.safeParse(jsonFrom(reply));
  if (!parsed.success) throw new Error("Claude's answer didn't have the expected fields. Try again.");
  return parsed.data;
}

export async function ask<T extends z.ZodType>(ai: AiSettings, system: string, user: string, schema: T, maxTokens = 4000): Promise<z.infer<T>> {
  if ((ai.claudeVia ?? "code") === "code") return askViaClaudeCode(ai, system, user, schema);
  if (!ai.claudeKey) throw new Error("Add your Claude API key in Settings → AI generation.");
  const client = new Anthropic({ apiKey: ai.claudeKey, dangerouslyAllowBrowser: true });
  const model = ai.claudeModel || "claude-opus-5-5";
  // Server-side refusal fallback exists for Opus/Sonnet 5.5, not Haiku 5.5.
  const fallback = model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  const res = await client.beta.messages.parse({
    model,
    max_tokens: maxTokens,
    ...fallback,
    system,
    messages: [{ role: "user", content: user }],
    output_config: { effort: "low", format: zodOutputFormat(schema) },
  });
  if (res.stop_reason === "refusal") throw new Error("Claude declined to write this prompt. Try rewording the description.");
  if (!res.parsed_output) throw new Error("Claude's answer couldn't be read. Try again.");
  return res.parsed_output as z.infer<T>;
}

// ------------------------------------------------------------ character

const Character = z.object({
  tags: z.string().describe("the person only: gender presentation, apparent age, build, face, hair style and colour, eyes, skin, expression, notable features. No clothing."),
  top: z.string().describe("simple upper-body clothing they wear when nothing is equipped"),
  bottom: z.string().describe("simple lower-body clothing they wear when nothing is equipped"),
  shoes: z.string().describe("footwear when nothing is equipped (or 'barefoot')"),
});
export type CharacterPrompt = z.infer<typeof Character>;

export function expandCharacter(ai: AiSettings, family: Family, description: string) {
  return ask(
    ai,
    `You write prompts for a local anime/cartoon image model that draws the player's RPG hero. Write in ${STYLE_GUIDE[family]}
Expand the player's description faithfully: keep everything they asked for, fill in only what's missing with choices that fit their description, never contradict them, never add NSFW content.
Keep "tags" to about 12-25 tags. Clothing goes only in top/bottom/shoes, kept simple (equipment will be layered on in the prompt later).`,
    `Player's description of their hero:\n${description}`,
    Character,
  );
}

// ------------------------------------------------------------ items

const Item = z.object({
  name: z.string().describe("a short item name"),
  icon: z.string().describe("prompt tags for the item alone as a game icon: the object, its material, colours, details. No person."),
  look: z.string().describe("prompt tags for how it looks while worn or held by the hero, e.g. 'holding a crystal sword' or 'black leather jacket with silver buckles'"),
  emoji: z.string().describe("one emoji that fits it, Windows 10 compatible"),
});
export type ItemPrompt = z.infer<typeof Item>;

const SLOT_HINT: Record<Slot, string> = {
  head: "headwear (hat, helmet, hood, crown, hair accessory)",
  torso: "upper-body clothing or armor",
  legs: "trousers, skirt or leg armor",
  feet: "shoes or boots",
  weapon: "a weapon held in the main hand",
  offhand: "something held or worn on the off hand (shield, book, lantern, orb)",
};

const KIND_HINT = {
  consumable: "a consumable item (potion, food, scroll, charm) that is used up",
  material: "a crafting material (ore, cloth, gem, monster part)",
  monster: "a monster or creature the hero fights (the creature alone, full body, no background)",
};

/** `what` is the equipment slot, or "consumable" / "material" / "monster" for other things. */
export function expandItem(ai: AiSettings, family: Family, what: Slot | keyof typeof KIND_HINT, name: string, description: string) {
  return ask(
    ai,
    `You write prompts for a local anime/cartoon image model for an RPG's equipment. Write in ${STYLE_GUIDE[family]}
The item is ${what in KIND_HINT ? KIND_HINT[what as keyof typeof KIND_HINT] : SLOT_HINT[what as Slot]}. Keep the player's idea, add useful visual detail, keep each field under ~20 tags. No NSFW content.`,
    `Item name (may be empty): ${name || "(none)"}\nPlayer's description:\n${description}`,
    Item,
  );
}

const Descriptions = z.object({
  options: z
    .array(
      z.object({
        flavour: z.string().describe("one-line flavour text, under ~90 characters"),
        looks: z.string().describe("one plain sentence on what the item itself looks like: shape, material, colours, details"),
        worn: z.string().describe("one plain sentence on how it looks on the hero (worn or held); empty for non-equipment"),
      }),
    )
    .describe("4 options"),
});
export type DescriptionOption = z.infer<typeof Descriptions>["options"][number];

/** Description options for an item, from the player's idea. */
export async function suggestDescriptions(ai: AiSettings, it: { name: string; kind: string; slot?: string; rarity: string }, idea: string) {
  const r = await ask(
    ai,
    `You write item descriptions for a light-hearted RPG habit tracker. Give 4 options whose flavour lines differ in tone (witty, epic, cosy, mysterious), each with a matching sentence on how the item looks and, for equipment, how it looks on the hero. Plain text, no quotes, no emoji. Follow the player's idea.`,
    `Item: ${it.name || "(unnamed)"}, ${it.kind}${it.slot ? ` (${it.slot})` : ""}, ${it.rarity}.\nWhat the player wants:\n${idea}`,
    Descriptions,
  );
  return r.options;
}

const IconIdeas = z.object({
  options: z.array(z.string().describe("1-2 plain sentences describing the object itself")).describe("4 options"),
});

/** Ways the item's icon could look, from the player's idea, to pick from. */
export async function suggestIconIdeas(ai: AiSettings, it: { name: string; kind: string; slot?: string; rarity: string }, idea: string) {
  const r = await ask(
    ai,
    `You help a player describe how an item from their light-hearted RPG habit tracker should look as a game icon; a local image model draws it. Give 4 options, each 1-2 plain sentences about the object alone: shape, material, colours, small details. Keep everything the player asked for; the options differ in the details you add. No person, no background, no quotes, no emoji, no NSFW content.`,
    `Item: ${it.name || "(unnamed)"}, ${it.kind}${it.slot ? ` (${it.slot})` : ""}, ${it.rarity}.\nWhat the player wants:\n${idea}`,
    IconIdeas,
  );
  return r.options;
}

const HeroDescriptions = z.object({
  options: z.array(z.string().describe("2-4 short sentences of plain text")).describe("4 options"),
});

/** Fuller descriptions of the hero from what the player wrote, to pick from. */
export async function suggestHeroDescriptions(ai: AiSettings, idea: string, who: { gender?: string; age?: number }) {
  const r = await ask(
    ai,
    `You help a player describe the hero of their light-hearted RPG habit tracker; a local image model draws the hero from this description. Give 4 options, each 2-4 short sentences of plain text covering build, face, hair, eyes, skin, expression and vibe. Keep everything the player wrote and expand it with fitting visual detail; the options differ in the details you add. Leave clothing out (equipment is drawn on separately). No quotes, no emoji, no NSFW content.`,
    [who.gender && `Gender: ${who.gender}`, who.age && `Age: ${who.age}`, `What the player wrote:\n${idea}`].filter(Boolean).join("\n"),
    HeroDescriptions,
  );
  return r.options;
}

// ------------------------------------------------------------ outfit

export interface OutfitInput {
  character: string;
  base: { top: string; bottom: string; shoes: string };
  /** slot -> worn look */
  gear: Partial<Record<Slot, string>>;
  style: string;
}

/** Rules for how gear and the base outfit interact. Used by both paths below. */
export const OUTFIT_RULES = `- An item in a slot replaces the base clothing of that slot: torso replaces the base top, legs the base bottom, feet the base shoes.
- Head items: a helmet or mask that covers the face hides the hair and eye tags (drop them); hats, hoods, bandanas and crowns keep the hair.
- Torso armor worn over clothing may keep a hint of the base top only if it makes sense (e.g. a vest over a shirt).
- The weapon is held in the right hand; an off-hand item is on/in the left arm. Two-handed weapons (staff, spear, polearm, greatsword) with an off-hand item: hold the weapon in one hand.
- Order: person tags first, then clothing from head to feet, then held items, then style words.
- Keep it concise (about 40-70 tags), no duplicates, nothing contradictory, no NSFW content.`;

/** Without Claude: a plain, rule-following merge. */
export function composeLocal(o: OutfitInput): string {
  const covered = /great helm|covering (the )?face|full helm|mask/i.test(o.gear.head ?? "");
  const person = covered ? o.character.split(",").filter((t) => !/hair|eyes?\b/i.test(t)).join(",") : o.character;
  return [
    person,
    o.gear.head,
    o.gear.torso ?? o.base.top,
    o.gear.legs ?? o.base.bottom,
    o.gear.feet ?? o.base.shoes,
    o.gear.weapon,
    o.gear.offhand,
    o.style,
  ]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(", ");
}

const Outfit = z.object({ prompt: z.string().describe("the final positive prompt") });

export async function composeOutfit(ai: AiSettings, family: Family, o: OutfitInput): Promise<string> {
  const r = await ask(
    ai,
    `You merge an RPG hero's description and their equipped gear into one image prompt for a local image model. Write in ${STYLE_GUIDE[family]}
Rules:
${OUTFIT_RULES}
Do not add framing, background or quality tags; the app adds those.`,
    JSON.stringify({ person: o.character, base_outfit: o.base, equipped: o.gear, style: o.style }, null, 2),
    Outfit,
  );
  return r.prompt;
}
