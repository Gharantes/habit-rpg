// One generation at a time, with progress, shared by every screen.
import { useSyncExternalStore } from "react";
import { ITEMS } from "../data/items";
import type { Action } from "../game";
import type { AiSettings, GameState, Slot } from "../types";
import { claudeReady, composeLocal, composeOutfit, type OutfitInput } from "./claude";
import { generate } from "./comfy";
import { newImageName, saveAiImage } from "./images";
import { LOOKS } from "./looks";
import { HERO_FRAMING, HERO_NEGATIVE, ICON_FRAMING, ICON_NEGATIVE, profileFor } from "./profiles";

export const DEFAULT_AI: AiSettings = {
  comfyUrl: "http://127.0.0.1:8188",
  launcher: "D:\\habit-rpg-ai\\start-comfyui.bat",
  claudeVia: "code",
  claudeKey: "",
  claudeModel: "claude-opus-5-5",
  style: "anime, cartoon style, clean lineart, flat colors",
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

export function gearLooks(s: GameState): Partial<Record<Slot, string>> {
  const out: Partial<Record<Slot, string>> = {};
  for (const k of SLOTS) {
    const id = s.character.equipment[k];
    if (!id) continue;
    const it = ITEMS[id];
    out[k] = (it?.look?.trim() || LOOKS[id]) ?? it?.name ?? id;
  }
  return out;
}

// ------------------------------------------------------------ job store

export interface Job {
  kind: "hero" | "icon";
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

/** Builds the hero prompt (via Claude when a key is set) and generates the picture. */
export async function generateHero(s: GameState, dispatch: (a: Action) => void, opts: { seed?: number } = {}) {
  const ai = s.character.ai;
  const cfg = aiSettings(s);
  if (!ai?.tags) throw new Error("Describe your hero first.");
  if (!ai.model) throw new Error("Pick an image model for your hero.");
  const key = outfitKey(s);
  const p = profileFor(ai.model);
  return run("hero", "Drawing your hero…", async (onProgress, signal) => {
    const character = [ai.gender?.trim(), ai.age && `${ai.age} years old`, ai.tags].filter(Boolean).join(", ");
    const input: OutfitInput = { character, base: ai.base, gear: gearLooks(s), style: cfg.style };
    let core = composeLocal(input);
    if (claudeReady(cfg)) {
      patch({ label: "Claude is writing the prompt…" });
      try {
        core = await composeOutfit(cfg, p.family, input);
      } catch {
        /* fall back to the plain merge */
      }
    }
    patch({ label: "Drawing your hero…" });
    const positive = [p.prefix, core, HERO_FRAMING, p.suffix].filter(Boolean).join(", ");
    const b64 = await generate(
      cfg.comfyUrl,
      { ckpt: ai.model, positive, negative: `${p.negative}, ${HERO_NEGATIVE}`, width: p.hero.w, height: p.hero.h, seed: opts.seed ?? ai.seed },
      onProgress,
      signal,
    );
    const name = newImageName("hero");
    await saveAiImage(name, b64);
    dispatch({ type: "aiImage", outfitKey: key, image: name, prompt: positive });
    return name;
  });
}

// ------------------------------------------------------------ icons

export async function generateIcon(s: GameState, ckpt: string, iconTags: string, seed = Math.floor(Math.random() * 1e9)) {
  const cfg = aiSettings(s);
  const p = profileFor(ckpt);
  return run("icon", "Drawing the item icon…", async (onProgress, signal) => {
    const positive = [p.prefix, iconTags, ICON_FRAMING, cfg.style, p.suffix].filter(Boolean).join(", ");
    const b64 = await generate(cfg.comfyUrl, { ckpt, positive, negative: `${p.negative}, ${ICON_NEGATIVE}`, width: p.icon.w, height: p.icon.h, seed }, onProgress, signal);
    const name = newImageName("icon");
    await saveAiImage(name, b64);
    return name;
  });
}
