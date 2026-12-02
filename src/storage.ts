import { invoke } from "@tauri-apps/api/core";
import { makeInitialState } from "./seed";
import type { GameState } from "./types";

const KEY = "habit-rpg-save";
export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function loadRaw(): Promise<string | null> {
  return inTauri ? invoke<string | null>("load_state") : localStorage.getItem(KEY);
}

export async function saveRaw(data: string): Promise<void> {
  if (inTauri) await invoke("save_state", { data });
  else localStorage.setItem(KEY, data);
}

export async function saveLocation(): Promise<string> {
  return inTauri ? invoke<string>("save_location") : "browser localStorage (dev mode)";
}

/** Writes the JSON to Downloads and returns the path. */
export async function exportFile(data: string, fileName: string): Promise<string> {
  if (inTauri) return invoke<string>("export_save", { data, fileName });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
  return fileName;
}

export function serialize(s: GameState): string {
  const { fx: _fx, ...rest } = s;
  return JSON.stringify(rest);
}

/**
 * Turns parsed JSON into a complete GameState, filling anything missing with
 * defaults so older or hand-edited saves still load. Throws if it isn't a save.
 */
export function normalize(raw: unknown): GameState {
  if (!raw || typeof raw !== "object" || !("character" in raw) || !("tasks" in raw)) {
    throw new Error("This doesn't look like a Habit RPG save file.");
  }
  const d = makeInitialState();
  const r = raw as Partial<GameState>;
  const s: GameState = {
    version: 1,
    character: { ...d.character, ...r.character },
    attributes: Array.isArray(r.attributes) ? r.attributes : d.attributes,
    tasks: Array.isArray(r.tasks) ? r.tasks : [],
    shop: Array.isArray(r.shop) ? r.shop : [],
    settings: { ...d.settings, ...r.settings },
    lastCron: typeof r.lastCron === "string" ? r.lastCron : null,
    log: Array.isArray(r.log) ? r.log : [],
    stats: { ...d.stats, ...r.stats },
    fx: [],
  };
  s.character.attrs = { ...(r.character?.attrs ?? {}) };
  for (const a of s.attributes) s.character.attrs[a.id] ??= 0;
  for (const t of s.tasks) {
    t.reward = { xp: t.reward?.xp ?? 0, gold: t.reward?.gold ?? 0, attrs: { ...(t.reward?.attrs ?? {}) } };
    t.notes ??= "";
    if (t.kind === "habit") t.log ??= {};
    if (t.kind === "daily") {
      t.history ??= [];
      t.checklist ??= [];
      t.awarded ??= null;
    }
    if (t.kind === "todo") {
      t.checklist ??= [];
      t.awarded ??= null;
    }
  }
  return s;
}
