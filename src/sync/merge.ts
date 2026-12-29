// How the saves of several computers become one. The service keeps a save from some time ago and every
// action since, so what was done on each computer can be put in order and played again.
import { aiSettings } from "../ai/jobs";
import { applyCatalog } from "../data/items";
import { applyMonsters } from "../data/monsters";
import { gameToday, play, questPoint, type Action, type Entry } from "../game";
import { normalize } from "../storage";
import type { AiSettings, GameState, SyncInfo } from "../types";

const FORMAT = 1;
const DAY = 86_400_000;
/** Actions older than FOLD_AFTER days are folded into the old save, down to KEEP days. */
const KEEP = 30;
const FOLD_AFTER = 60;

/** Settings that belong to each computer. */
const LOCAL = ["comfyUrl", "launcher", "claudeVia", "claudeKey", "claudeModel"] as const satisfies (keyof AiSettings)[];

/** What the sync service keeps. */
export interface Doc {
  format: number;
  id: string;
  /** the save as it was at `since`, before `actions` */
  start: unknown;
  since: number;
  actions: Entry[];
  /** the save after them */
  state: unknown;
}

type Synced = { type: "synced"; sync: Omit<SyncInfo, "pending">; sent: string[]; base?: GameState };
export type SyncAction = Action | Synced;
export type SyncEntry = Omit<Entry, "action"> & { action: SyncAction };

const useCatalog = (s: GameState) => {
  applyCatalog(s.customItems, s.deletedItems);
  applyMonsters(s.customMonsters, s.deletedMonsters);
};

/** A save without what stays on its computer. */
export function shareable(s: GameState): Partial<GameState> {
  const { fx: _f, popups: _p, sync: _s, ...rest } = s;
  const ai: Partial<AiSettings> = { ...s.settings.ai };
  for (const k of LOCAL) delete ai[k];
  return { ...rest, settings: { ...s.settings, ai: ai as AiSettings } };
}

/** `s` with this computer's own settings, taken from `mine`. */
function withLocal(s: GameState, mine: GameState): GameState {
  const ai: Partial<AiSettings> = { ...s.settings.ai };
  for (const k of LOCAL) {
    delete ai[k];
    if (mine.settings.ai?.[k] !== undefined) Object.assign(ai, { [k]: mine.settings.ai[k] });
  }
  return { ...s, settings: { ...s.settings, ai: ai as AiSettings } };
}

const changedKeys = (old: object, next: object) =>
  [...new Set([...Object.keys(old), ...Object.keys(next)])].filter((k) => JSON.stringify(old[k as never]) !== JSON.stringify(next[k as never]));

/** The action as it has to be played on another save, or null when there's nothing to share. */
function record(before: GameState, after: GameState, action: Action, ts: number): Action | null {
  switch (action.type) {
    case "toggleDaily": {
      const t = after.tasks.find((x) => x.id === action.id);
      return { ...action, to: t?.kind === "daily" && t.completedOn === gameToday(after.settings, ts) };
    }
    case "toggleTodo": {
      const t = after.tasks.find((x) => x.id === action.id);
      return { ...action, to: t?.kind === "todo" && t.done };
    }
    case "toggleCheck":
      return { ...action, to: after.tasks.find((t) => t.id === action.taskId)?.checklist.find((i) => i.id === action.itemId)?.done };
    case "foldLoose":
      return { ...action, to: after.looseCollapsed };
    case "saveTask": {
      const old = before.tasks.find((t) => t.id === action.task.id);
      return old ? { ...action, changed: changedKeys(old, action.task) } : action;
    }
    case "saveShopItem": {
      const old = before.shop.find((r) => r.id === action.item.id);
      return old ? { ...action, changed: changedKeys(old, action.item) } : action;
    }
    case "questStep":
    case "questPick":
    case "answerInvite":
    case "abandonQuest":
    case "closeQuest":
    case "battleEnd":
      return { ...action, at: questPoint(before) };
    case "updateSettings": {
      if (!action.patch.ai) return action;
      const old = aiSettings(before);
      const ai = Object.fromEntries(Object.entries(action.patch.ai).filter(([k, v]) => !LOCAL.includes(k as never) && v !== old[k as keyof AiSettings]));
      const { ai: _, ...patch } = action.patch;
      if (Object.keys(ai).length) return { ...action, patch: { ...patch, ai } };
      return Object.keys(patch).length ? { ...action, patch } : null;
    }
    case "replace":
      return { ...action, state: shareable(action.state) as GameState };
    default:
      return action;
  }
}

/** Whether `next` only carries on typing in the field that `last` changed. */
const carriesOn = (last: Action | undefined, next: Action) =>
  (next.type === "updateSettings" || next.type === "updateCharacter") &&
  last?.type === next.type &&
  JSON.stringify(Object.keys(last.patch)) === JSON.stringify(Object.keys(next.patch)) &&
  !("ai" in next.patch && "ai" in last.patch && JSON.stringify(Object.keys(next.patch.ai!)) !== JSON.stringify(Object.keys(last.patch.ai!)));

/** The app's reducer: plays an action and, for a synced save, notes it down to be sent. */
export function step(state: GameState, { id, ts, action }: SyncEntry): GameState {
  if (action.type === "synced") {
    const sent = new Set(action.sent);
    const pending = (state.sync?.pending ?? []).filter((e) => !sent.has(e.id));
    const sync = { ...action.sync, pending };
    if (!action.base) return { ...state, sync };
    return { ...withLocal(replay(action.base, pending), state), fx: state.fx, popups: state.popups, sync };
  }
  if (action.type === "load") return action.state;
  const { sync, ...game } = state;
  const next = play(game, { id, ts, action });
  if (next === game) return state;
  if (!sync) return { ...next, sync: undefined };
  if (action.type === "dismissFx" || action.type === "dismissPopup") return { ...next, sync };
  const noted = record(game, next, action, ts);
  if (!noted) return { ...next, sync };
  const pending = carriesOn(sync.pending[sync.pending.length - 1]?.action, noted) ? sync.pending.slice(0, -1) : sync.pending;
  return { ...next, sync: { ...sync, pending: [...pending, { id, ts, action: noted }] } };
}

/** Plays entries over a save, none of them earlier than `since`. */
export function replay(base: GameState, entries: Entry[], since = 0): GameState {
  let s: GameState = { ...base, fx: [], popups: [] };
  useCatalog(s);
  for (const e of entries) s = e.action.type === "replace" ? normalize(structuredClone(e.action.state)) : play(s, { ...e, ts: Math.max(e.ts, since) });
  useCatalog(s);
  return { ...s, fx: [], popups: [] };
}

export function readDoc(body: string): Doc {
  const doc = JSON.parse(body) as Doc;
  if (doc?.format > FORMAT) throw new Error("Another computer has a newer Habit RPG. Update this one to sync.");
  if (doc?.format !== FORMAT || typeof doc.id !== "string" || !Array.isArray(doc.actions)) throw new Error("The save on the sync service can't be read.");
  return doc;
}

/** What to keep on the service for a save that isn't there yet. */
export const firstDoc = (s: GameState, now: number): Doc => ({ format: FORMAT, id: s.sync!.id, start: shareable(s), since: now, actions: [], state: shareable(s) });

const byTime = (a: Entry, b: Entry) => a.ts - b.ts;

/** Moves actions older than KEEP days into the old save, once there are some older than FOLD_AFTER. */
function fold(doc: Doc, now: number): Doc {
  if (!doc.actions.some((e) => e.ts < now - FOLD_AFTER * DAY)) return doc;
  const cut = now - KEEP * DAY;
  const old = doc.actions.filter((e) => e.ts < cut).sort(byTime);
  const start = replay(normalize(doc.start), old, doc.since);
  return { ...doc, start: shareable(start), since: cut, actions: doc.actions.filter((e) => e.ts >= cut) };
}

/**
 * Brings this computer's save `mine` and the service's together. `state` is the result when the
 * service had something new, and `doc` what to send when this computer did.
 */
export function combine(mine: GameState, doc: Doc, version: string, now: number): { state?: GameState; doc?: Doc } {
  try {
    const known = new Set(doc.actions.map((e) => e.id));
    const fresh = mine.sync!.pending.filter((e) => !known.has(e.id));
    const actions = [...doc.actions, ...fresh];
    let state: GameState | undefined;
    if (version !== mine.sync!.version) {
      const last = doc.actions.reduce((t, e) => Math.max(t, e.ts), doc.since);
      // Only when some of this computer's actions came before the service's last one is all of it played again.
      state = fresh.every((e) => e.ts >= last)
        ? replay(normalize(doc.state), fresh)
        : replay(normalize(doc.start), [...actions].sort(byTime), doc.since);
    }
    return { state, doc: fresh.length ? fold({ ...doc, actions, state: shareable(state ?? mine) }, now) : undefined };
  } finally {
    useCatalog(mine);
  }
}

/** The service's save, to be used in place of `mine`. */
export function takeOver(mine: GameState, doc: Doc): GameState {
  try {
    return normalize(doc.state);
  } finally {
    useCatalog(mine);
  }
}
