import { applyCatalog } from "./data/items";
import { applyMonsters } from "./data/monsters";
import { newTask, uid } from "./game";
import { DEFAULT_SKILLS, makeInitialState } from "./seed";
import type { Companion, Daily, GameState } from "./types";

/** Saves from before multiple chats kept one `chat` list per companion. */
function migrateChat(c: Companion & { chat?: NonNullable<Companion["chats"]>[number]["msgs"] }): Companion {
  const { chat, ...rest } = c;
  return chat?.length && !rest.chats ? { ...rest, chats: [{ id: uid(), started: chat[0].ts, msgs: chat }] } : rest;
}

const KEY = "habit-rpg-save";

declare global {
  interface Window {
    /** From electron/preload.cjs; missing when the page runs in a browser. */
    backend?: { invoke(command: string, args?: unknown): Promise<{ value: unknown } | { error: string }> };
  }
}

/** Whether this is the desktop app, rather than the page in a browser. */
export const inApp = typeof window !== "undefined" && !!window.backend;

/** Calls a command of electron/backend.js; rejects with its error message. */
export async function invoke<T>(command: string, args?: unknown): Promise<T> {
  const reply = await window.backend!.invoke(command, args);
  if ("error" in reply) throw reply.error;
  return reply.value as T;
}

export async function loadRaw(): Promise<string | null> {
  return inApp ? invoke<string | null>("load_state") : localStorage.getItem(KEY);
}

export async function saveRaw(data: string): Promise<void> {
  if (inApp) await invoke("save_state", { data });
  else localStorage.setItem(KEY, data);
}

export async function saveLocation(): Promise<string> {
  return inApp ? invoke<string>("save_location") : "browser localStorage (dev mode)";
}

/** Writes the JSON to Downloads and returns the path. */
export async function exportFile(data: string, fileName: string): Promise<string> {
  if (inApp) return invoke<string>("export_save", { data, fileName });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
  return fileName;
}

export function serialize(s: GameState): string {
  const { fx: _fx, popups: _p, ...rest } = s;
  return JSON.stringify(rest);
}

/** For exports people might share: same as serialize, minus the Claude API key and the sync's bookkeeping. */
export function serializeForExport(s: GameState): string {
  const copy = JSON.parse(serialize({ ...s, sync: undefined }));
  if (copy.settings?.ai) copy.settings.ai.claudeKey = "";
  return JSON.stringify(copy, null, 2);
}

/**
 * Turns parsed JSON into a complete GameState, filling anything missing with
 * defaults so older (v1) or hand-edited saves still load. Throws if it isn't a save.
 */
export function normalize(raw: unknown): GameState {
  if (!raw || typeof raw !== "object" || !("character" in raw) || !("tasks" in raw)) {
    throw new Error("This doesn't look like a Habit RPG save file.");
  }
  const d = makeInitialState();
  const r = raw as Partial<GameState>;
  const rc = (r.character ?? {}) as Partial<GameState["character"]>;
  const s: GameState = {
    version: 2,
    character: {
      ...d.character,
      ...rc,
      appearance: { ...d.character.appearance, ...rc.appearance },
      equipment: rc.equipment ?? d.character.equipment,
      inventory: rc.inventory ?? d.character.inventory,
      boosts: Array.isArray(rc.boosts) ? rc.boosts : [],
    },
    attributes: Array.isArray(r.attributes) ? r.attributes : d.attributes,
    skills: Array.isArray(r.skills) ? r.skills : d.skills,
    tasks: Array.isArray(r.tasks) ? r.tasks : [],
    shop: Array.isArray(r.shop) ? r.shop : [],
    settings: { ...d.settings, ...r.settings },
    lastCron: typeof r.lastCron === "string" ? r.lastCron : null,
    log: Array.isArray(r.log) ? r.log : [],
    stats: { ...d.stats, ...r.stats, byDay: { ...(r.stats?.byDay ?? {}) } },
    achievements: { ...(r.achievements ?? {}) },
    customItems: Array.isArray(r.customItems) ? r.customItems : [],
    deletedItems: Array.isArray(r.deletedItems) ? r.deletedItems : [],
    customMonsters: Array.isArray(r.customMonsters) ? r.customMonsters : [],
    deletedMonsters: Array.isArray(r.deletedMonsters) ? r.deletedMonsters : [],
    questBoard: Array.isArray(r.questBoard) ? r.questBoard : [],
    activeQuest: r.activeQuest ?? null,
    companions: Array.isArray(r.companions) ? r.companions.map(migrateChat) : [],
    todoSections: Array.isArray(r.todoSections) ? r.todoSections : [],
    looseCollapsed: r.looseCollapsed === true,
    newGame: r.newGame === true, // older saves predate it and skip creation
    sync: typeof r.sync?.id === "string" && Array.isArray(r.sync.pending) ? r.sync : undefined,
    fx: [],
    popups: [],
  };
  applyCatalog(s.customItems, s.deletedItems);
  applyMonsters(s.customMonsters, s.deletedMonsters);
  const oldStats = (r.stats ?? {}) as { questsCompleted?: number; bossesDefeated?: number };
  s.stats.questsCompleted = oldStats.questsCompleted ?? oldStats.bossesDefeated ?? 0;
  delete (s.stats as { bossesDefeated?: number }).bossesDefeated;
  const legacy = rc as { energy?: number; maxEnergy?: number };
  s.character.questPoints = rc.questPoints ?? legacy.energy ?? d.character.questPoints;
  delete (s.character as typeof legacy).energy;
  delete (s.character as typeof legacy).maxEnergy;
  migrateSkills(s);
  migrateQuestStyle(s);
  s.character.attrs = { ...(rc.attrs ?? {}) };
  s.character.skillXp = { ...(rc.skillXp ?? {}) };
  for (const a of s.attributes) s.character.attrs[a.id] ??= 0;
  for (const k of s.skills) s.character.skillXp[k.id] ??= 0;
  s.tasks = s.tasks.flatMap((t) => ((t.kind as string) === "habit" ? habitToDailies(t as unknown as OldHabit) : [t]));
  for (const t of s.tasks) {
    t.reward = {
      xp: t.reward?.xp ?? 0,
      gold: t.reward?.gold ?? 0,
      qp: t.reward?.qp ?? 1,
      attrs: { ...(t.reward?.attrs ?? {}) },
      skills: { ...(t.reward?.skills ?? {}) },
    };
    t.notes ??= "";
    t.category ??= "";
    t.bg ??= null;
    if (t.kind === "daily") {
      const dt = t as Daily;
      dt.history ??= [];
      dt.checklist ??= [];
      dt.awarded ??= null;
      dt.target ??= 1;
      dt.progress ??= 0;
      dt.progressOn ??= null;
      dt.time ??= null;
      dt.schedule ??= { type: "daily" };
      dt.counts ??= {};
    }
    if (t.kind === "todo") {
      t.checklist ??= [];
      t.awarded ??= null;
      if (!t.section || !s.todoSections!.some((x) => x.id === t.section)) t.section = "";
    }
  }
  return s;
}

/** Quest style defaults before 2026-12-20; saves store the whole AI config, so they kept these. */
const OLD_QUEST_TONE = "a light-hearted isekai adventurers' guild: warm, a little funny, never grim or gory. No NSFW content.";
const OLD_NOTICE_PROMPT = `You write quest notices for the guild board of a habit-tracker RPG, in the style of {style}
Write 3 varied notices (different kinds of jobs: hunting, investigating, escorting, retrieving, odd requests). Ranks go from F (easy errands) to S (legendary). Use ranks from F up to {maxRank}, mostly around the hero's own rank.`;

/** Drops unedited old quest-style defaults so the current ones apply; the player's own edits stay. */
/** The step prompt before companions; saves holding it unchanged get the new default. */
export const OLD_STEP_PROMPT = `You are the narrator of a text-adventure quest in a habit-tracker RPG, in the style of {style}
Each reply is ONE step: narrate what happens, apply effects, and offer 2-4 choices. A quest lasts 5-{maxSteps} steps and ends in success ("won") or failure ("failed").
- Choices may carry a check on one of the listed attribute/skill ids. The game rolls it; you get the result next step. Make outcomes matter: a failed sneak can start a fight that could have been avoided, a failed climb can cost HP, a sharp investigation can find extra gold or an item.
- To start a fight, add a "fight" effect and no choices; you'll get the result next step. Prefer monsters from the list; create a new one only when the story needs it.
- Rewards should fit what happened and stay within the stated budget and rarity. You may give listed items, create new equipment or items, or let the hero find a recipe (createItem with give=false and a recipe of listed ingredients).
- Every new item or monster needs an iconPrompt.
- Keep it moving; don't repeat earlier narration.`;

export function migrateQuestStyle(s: GameState): void {
  const ai = s.settings.ai;
  if (ai?.questTone === OLD_QUEST_TONE) delete (ai as Partial<typeof ai>).questTone;
  if (ai?.questNoticePrompt === OLD_NOTICE_PROMPT) delete (ai as Partial<typeof ai>).questNoticePrompt;
  if (ai?.questStepPrompt === OLD_STEP_PROMPT) delete (ai as Partial<typeof ai>).questStepPrompt;
}

/** Old default skill (id + original name) → its RPG replacement in DEFAULT_SKILLS. */
const OLD_SKILLS: Record<string, [string, string]> = {
  fitness: ["Fitness", "athletics"],
  learning: ["Learning", "lore"],
  mindfulness: ["Mindfulness", "meditation"],
  productivity: ["Productivity", "tactics"],
  creativity: ["Creativity", "performance"],
};

/**
 * Renames un-renamed old default skills in place (id kept, so XP and rewards stay linked)
 * and adds the new defaults once. Runs only while an old default is still present.
 */
export function migrateSkills(s: GameState): void {
  const stale = s.skills.filter((k) => OLD_SKILLS[k.id]?.[0] === k.name);
  if (!stale.length) return;
  for (const k of stale) {
    const { id: _id, ...look } = DEFAULT_SKILLS.find((d) => d.id === OLD_SKILLS[k.id][1])!;
    Object.assign(k, look);
  }
  const replaced = new Set(Object.values(OLD_SKILLS).map(([, id]) => id));
  for (const d of DEFAULT_SKILLS) {
    if (!replaced.has(d.id) && !s.skills.some((k) => k.id === d.id || k.name === d.name)) s.skills.push({ ...d });
  }
}

/** Pre-2026-12 saves had a separate "habit" kind: + / − buttons and a per-day tap log. */
interface OldHabit {
  id: string;
  up?: boolean;
  down?: boolean;
  hpPenalty?: number;
  log?: Record<string, { up: number; down: number }>;
}

/** A habit becomes a no-limit daily (its +) and/or a negative no-limit daily (its −). */
function habitToDailies(h: OldHabit): Daily[] {
  const { up = true, down = false, log = {}, ...base } = h as OldHabit & Record<string, unknown>;
  const make = (id: string, side: "up" | "down"): Daily => ({
    ...(newTask("daily", "") as Daily),
    ...(base as object),
    id,
    kind: "daily",
    target: 0,
    negative: side === "down",
    counts: Object.fromEntries(Object.entries(log).filter(([, v]) => v?.[side] > 0).map(([k, v]) => [k, v[side]])),
  });
  const out: Daily[] = [];
  if (up) out.push(make(h.id, "up"));
  if (down) out.push(make(up ? uid() : h.id, "down"));
  return out;
}
