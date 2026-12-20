// One generation at a time, with progress, shared by every screen.
import { useSyncExternalStore } from "react";
import { ITEMS } from "../data/items";
import { MONSTERS } from "../data/monsters";
import { companionOutfitKey, type Action } from "../game";
import type { AiSettings, Companion, GameState, Slot } from "../types";
import { claudeReady, composeLocal, composeOutfit, expandCharacter, type OutfitInput } from "./claude";
import { generate, listCheckpoints } from "./comfy";
import { newImageName, saveAiImage } from "./images";
import { LOOKS } from "./looks";
import { HERO_FRAMING, HERO_NEGATIVE, ICON_FRAMING, ICON_NEGATIVE, familyOf, profileFor } from "./profiles";

export const DEFAULT_AI: AiSettings = {
  comfyUrl: "http://127.0.0.1:8188",
  launcher: "D:\\habit-rpg-ai\\start-comfyui.bat",
  claudeVia: "code",
  claudeKey: "",
  claudeModel: "claude-opus-5-5",
  style: "anime, cartoon style, clean lineart, flat colors",
  questTone: "grounded low fantasy: a believable, lived-in world with real stakes and a bit of an edge. Serious, plain-spoken narration. No jokes, puns, whimsy or cute names. Danger is real but never gory. No NSFW content.",
  questNoticePrompt: `You write quest notices for the guild board of a habit-tracker RPG, in the style of {style}
Write 3 varied notices (different kinds of jobs: hunting, investigating, escorting, retrieving, odd requests). Ranks go from F (easy errands) to S (legendary). Use ranks from F up to {maxRank}, mostly around the hero's own rank.
Titles are short and plain ("The Locked Library", "The Mossford Road"). Each summary is 2-3 plain sentences: start with the concrete problem, then who wants it dealt with. Leave a little unexplained. No asides in parentheses, no comic details.`,
  questStepPrompt: `You are the narrator of a text-adventure quest in a habit-tracker RPG, in the style of {style}
Each reply is ONE step: narrate what happens, apply effects, and offer 2-4 choices. A quest lasts 5-{maxSteps} steps and ends in success ("won") or failure ("failed").
- Choices may carry a check on one of the listed attribute/skill ids. The game rolls it; you get the result next step. Make outcomes matter: a failed sneak can start a fight that could have been avoided, a failed climb can cost HP, a sharp investigation can find extra gold or an item.
- To start a fight, add a "fight" effect and no choices; you'll get the result next step. Prefer monsters from the list; create a new one only when the story needs it.
- Rewards should fit what happened and stay within the stated budget and rarity. You may give listed items, create new equipment or items, or let the hero find a recipe (createItem with give=false and a recipe of listed ingredients).
- Every new item or monster needs an iconPrompt.
- Companions listed in the context travel with the hero: give them lines and reactions that fit their personality. They never fight, help in fights or affect checks.
- When it fits the story, a character the hero meets may offer to join (recruit effect: a person, never an animal). At most one per quest.
- Keep it moving; don't repeat earlier narration.`,
  autoOnEquip: true,
  iconModel: "",
};

export const aiSettings = (s: GameState): AiSettings => ({ ...DEFAULT_AI, ...s.settings.ai });

const SLOTS: Slot[] = ["head", "torso", "legs", "feet", "weapon", "offhand"];

/** Identifies an outfit (and the hero description it was drawn for). */
export function outfitKey(s: GameState): string {
  const eq = s.character.equipment;
  return SLOTS.map((k) => eq[k] ?? "-").join("|");
}

export function gearLooks(s: GameState, equipment = s.character.equipment): Partial<Record<Slot, string>> {
  const out: Partial<Record<Slot, string>> = {};
  for (const k of SLOTS) {
    const id = equipment[k];
    if (!id) continue;
    const it = ITEMS[id];
    out[k] = (it?.look?.trim() || LOOKS[id]) ?? it?.name ?? id;
  }
  return out;
}

// ------------------------------------------------------------ job store

export interface Job {
  kind: "hero" | "icon" | "companion";
  label: string;
  progress: number;
  startedAt: number;
  error?: string;
  done?: boolean;
}

let job: Job | null = null;
let abort: AbortController | null = null;
const subs = new Set<() => void>();
const set = (j: Job | null) => {
  job = j;
  subs.forEach((f) => f());
};
const patch = (p: Partial<Job>) => job && set({ ...job, ...p });

export function useJob() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => job,
  );
}
export const isBusy = () => !!job && !job.done && !job.error;
export const clearJob = () => set(null);
export function cancelJob() {
  abort?.abort();
}

async function run<T>(kind: Job["kind"], label: string, work: (onProgress: (p: number) => void, signal: AbortSignal) => Promise<T>): Promise<T> {
  if (isBusy()) throw new Error("Another picture is still being generated.");
  abort = new AbortController();
  set({ kind, label, progress: 0, startedAt: Date.now() });
  try {
    const r = await work((p) => patch({ progress: p }), abort.signal);
    patch({ done: true, progress: 1 });
    setTimeout(() => job?.done && set(null), 1500);
    return r;
  } catch (e) {
    patch({ error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

// ------------------------------------------------------------ hero

type Who = { tags: string; description: string; gender?: string; age?: number; base: { top: string; bottom: string; shoes: string } };

/** Shared by hero and companions: person tags (written from the description when none are cached) + gear → positive prompt. */
async function lookPrompt(s: GameState, who: Who, gear: Partial<Record<Slot, string>>, model: string, fillBase = false): Promise<{ tags: string; base: Who["base"]; positive: string }> {
  const cfg = aiSettings(s);
  const p = profileFor(model);
  let { tags, base } = who;
  if (!tags) {
    const desc = [who.gender && `Gender: ${who.gender}`, who.age && `Age: ${who.age}`, who.description].filter(Boolean).join("\n");
    if (claudeReady(cfg)) {
      const x = await expandCharacter(cfg, p.family, desc);
      tags = x.tags;
      if (fillBase && !base.top) base = { top: x.top, bottom: x.bottom, shoes: x.shoes };
    } else tags = who.description.split("\n").map((l) => l.trim()).filter(Boolean).join(", ");
  }
  if (fillBase && !base.top) base = { top: "simple shirt", bottom: "trousers", shoes: "boots" };
  const character = [who.gender, who.age && `${who.age} years old`, tags].filter(Boolean).join(", ");
  const input: OutfitInput = { character, base, gear, style: cfg.style };
  let core = composeLocal(input);
  if (claudeReady(cfg)) {
    try {
      core = await composeOutfit(cfg, p.family, input);
    } catch {
      /* fall back to the plain merge */
    }
  }
  return { tags, base, positive: [p.prefix, core, HERO_FRAMING, p.suffix].filter(Boolean).join(", ") };
}

/** The exact positive prompt for the current gear, plus the person tags it used. */
export async function heroPrompt(s: GameState, model: string): Promise<{ tags: string; positive: string }> {
  const ai = s.character.ai;
  if (!ai?.tags && !ai?.description.trim()) throw new Error("Describe your hero first.");
  const { tags, positive } = await lookPrompt(s, ai, gearLooks(s), model);
  return { tags, positive };
}

/** A companion's prompt for their current gear; tags and base outfit come back so they can be cached. */
export function companionPrompt(s: GameState, comp: Companion, model: string) {
  return lookPrompt(s, { tags: comp.tags, description: comp.looks, gender: comp.gender, age: comp.age, base: comp.base }, gearLooks(s, comp.equipment), model, true);
}

/** Draws a companion in their current gear with the hero's model, and puts the picture on them. */
export async function drawCompanion(s: GameState, dispatch: (a: Action) => void, id: string) {
  const comp = s.companions.find((x) => x.id === id);
  if (!comp) throw new Error("That companion is gone.");
  const model = s.character.ai?.model;
  if (!model) throw new Error("Pick an image model for your hero first.");
  const key = companionOutfitKey(comp);
  const { tags, base, positive } = await companionPrompt(s, comp, model);
  const cfg = aiSettings(s);
  const p = profileFor(model);
  const image = await run("companion", `Drawing ${comp.name}…`, async (onProgress, signal) => {
    const b64 = await generate(cfg.comfyUrl, { ckpt: model, positive, negative: heroNegative(model), width: p.hero.w, height: p.hero.h, seed: comp.seed }, onProgress, signal);
    const name = newImageName("hero");
    await saveAiImage(name, b64);
    return name;
  });
  dispatch({ type: "companionImage", id, outfitKey: key, image, prompt: positive, tags, base });
}

export const heroNegative = (model: string) => `${profileFor(model).negative}, ${HERO_NEGATIVE}`;

/** Sends a finished prompt to ComfyUI and stores the picture (it shows in the Gallery); returns its file name. */
export function drawHero(s: GameState, model: string, positive: string, seed: number): Promise<string> {
  const cfg = aiSettings(s);
  const p = profileFor(model);
  return run("hero", "Drawing your hero…", async (onProgress, signal) => {
    const b64 = await generate(cfg.comfyUrl, { ckpt: model, positive, negative: heroNegative(model), width: p.hero.w, height: p.hero.h, seed }, onProgress, signal);
    const name = newImageName("hero");
    await saveAiImage(name, b64);
    return name;
  });
}

/** Automatic redraw on equip: builds the prompt, draws, and puts the picture on the hero. */
export async function generateHero(s: GameState, dispatch: (a: Action) => void) {
  const ai = s.character.ai;
  if (!ai?.tags) throw new Error("Describe your hero first.");
  if (!ai.model) throw new Error("Pick an image model for your hero.");
  const key = outfitKey(s);
  const { positive } = await heroPrompt(s, ai.model);
  const image = await drawHero(s, ai.model, positive, ai.seed);
  dispatch({ type: "aiImage", outfitKey: key, image, prompt: positive });
  return image;
}

// ------------------------------------------------------------ icons

/** The exact positive prompt ComfyUI gets for an icon drawn from these tags. */
export function iconPositive(s: GameState, ckpt: string, iconTags: string) {
  const p = profileFor(ckpt);
  return [p.prefix, iconTags, ICON_FRAMING, aiSettings(s).style, p.suffix].filter(Boolean).join(", ");
}

export const iconNegative = (ckpt: string) => `${profileFor(ckpt).negative}, ${ICON_NEGATIVE}`;

/** Draws an item or monster a quest created, from the look Claude wrote, and stores the picture on it. */
export async function drawCreation(s: GameState, dispatch: (a: Action) => void, kind: "item" | "monster", id: string) {
  const cfg = aiSettings(s);
  const target = kind === "item" ? ITEMS[id] : MONSTERS[id];
  if (target?.img) return; // already drawn (or the player picked a picture)
  if (!target?.iconPrompt) throw new Error("Nothing to draw from.");
  const models = cfg.iconModel ? [] : await listCheckpoints(cfg.comfyUrl);
  const ckpt = cfg.iconModel || models.find((m) => familyOf(m) === "sd15") || models[0];
  if (!ckpt) throw new Error("No ComfyUI model found.");
  const img = await generateIcon(s, ckpt, iconPositive(s, ckpt, target.iconPrompt));
  // re-read: the player may have edited it while it was drawing
  if (kind === "item" && ITEMS[id]) dispatch({ type: "saveItem", item: { ...ITEMS[id], img } });
  if (kind === "monster" && MONSTERS[id]) dispatch({ type: "saveMonster", monster: { ...MONSTERS[id], img } });
}

/** Draws a finished icon prompt (from iconPositive, maybe edited) and stores the picture; returns its file name. */
export async function generateIcon(s: GameState, ckpt: string, positive: string, seed = Math.floor(Math.random() * 1e9)) {
  const cfg = aiSettings(s);
  const p = profileFor(ckpt);
  return run("icon", "Drawing the item icon…", async (onProgress, signal) => {
    const b64 = await generate(cfg.comfyUrl, { ckpt, positive, negative: iconNegative(ckpt), width: p.icon.w, height: p.icon.h, seed }, onProgress, signal);
    const name = newImageName("icon");
    await saveAiImage(name, b64);
    return name;
  });
}
