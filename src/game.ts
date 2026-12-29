import { ITEMS, ITEM_LIST, applyCatalog, baseItem, isBuiltIn, isLive, marketMode, type ItemDef } from "./data/items";
import { ACHIEVEMENTS, RANKS, rankProgress } from "./data/world";
import { MONSTERS, applyMonsters, baseMonster, isBuiltInMonster, type Monster } from "./data/monsters";
import { MAX_STEPS, QUEST_RANKS, checkChance, clampEffects, statLevelOf } from "./quest/rules";
import type {
  ActiveQuest,
  AiLook,
  AiSettings,
  Appearance,
  Attribute,
  Character,
  Companion,
  Daily,
  DayStats,
  Difficulty,
  FxKind,
  GameState,
  QuestChoice,
  QuestEffect,
  QuestNotice,
  QuestStep,
  Reward,
  Settings,
  ShopItem,
  TodoSection,
  Skill,
  Slot,
  Task,
} from "./types";

/** The action being played (see `play`); null outside of one. */
let playing: { ts: number; id: string; ids: number; seed: number } | null = null;

const clock = () => playing?.ts ?? Date.now();

/** Math.random, or the numbers that follow from the action being played (mulberry32). */
function random(): number {
  if (!playing) return Math.random();
  let t = (playing.seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The number goes first: some ids keep only the first characters. */
export const uid = () => (playing ? `${(playing.ids++).toString(36)}${playing.id}` : crypto.randomUUID());

// ---------------------------------------------------------------- tuning

export const DIFFICULTIES: Record<
  Difficulty,
  { label: string; xp: number; gold: number; attr: number; skill: number; hp: number; drop: number }
> = {
  trivial: { label: "Trivial", xp: 5, gold: 1, attr: 1, skill: 5, hp: 1, drop: 0.15 },
  easy: { label: "Easy", xp: 10, gold: 2, attr: 1, skill: 10, hp: 2, drop: 0.25 },
  medium: { label: "Medium", xp: 20, gold: 4, attr: 2, skill: 20, hp: 4, drop: 0.35 },
  hard: { label: "Hard", xp: 35, gold: 7, attr: 3, skill: 35, hp: 7, drop: 0.5 },
};

/** XP needed to go from `level` to `level + 1`. */
export const xpToNext = (level: number) =>
  Math.round((0.25 * level * level + 10 * level + 90) / 10) * 10;

/** Attribute level from total points; each level costs 5 more than the last. */
export function attrLevel(points: number) {
  let level = 0;
  let rest = Math.max(0, points);
  while (rest >= 10 + 5 * level) {
    rest -= 10 + 5 * level;
    level++;
  }
  return { level, into: rest, need: 10 + 5 * level };
}

/** Skill level from total skill XP; level L -> L+1 costs 50·(L+1). */
export function skillLevel(xp: number) {
  let level = 0;
  let rest = Math.max(0, xp);
  while (rest >= 50 * (level + 1)) {
    rest -= 50 * (level + 1);
    level++;
  }
  return { level, into: rest, need: 50 * (level + 1) };
}

/** Daily streaks boost XP and gold by 2% per day, capped at +50%. */
export const streakBonus = (streak: number) => Math.min(streak * 0.02, 0.5);

export function presetReward(
  d: Difficulty,
  attrs: Record<string, number> = {},
  skills: Record<string, number> = {},
): Reward {
  const p = DIFFICULTIES[d];
  const a: Record<string, number> = {};
  const k: Record<string, number> = {};
  for (const [id, v] of Object.entries(attrs)) if (v > 0) a[id] = p.attr;
  for (const [id, v] of Object.entries(skills)) if (v > 0) k[id] = p.skill;
  return { xp: p.xp, gold: p.gold, attrs: a, skills: k, qp: 1 };
}

// ---------------------------------------------------------------- dates

const pad = (n: number) => String(n).padStart(2, "0");
export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const gameToday = (s: Settings, now = clock()) =>
  dateKey(new Date(now - s.dayStartHour * 3_600_000));
export function parseKey(k: string) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(k: string, n: number) {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
export const daysBetween = (a: string, b: string) =>
  Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86_400_000);

/** No-limit or negative dailies: every click counts on its own, skipping is free. */
export const perClick = (t: Daily) => t.target === 0 || !!t.negative;

export function isDueOn(t: Daily, k: string) {
  const s = t.schedule;
  switch (s.type) {
    case "daily":
      return true;
    case "weekly":
      return s.days.includes(parseKey(k).getDay());
    case "monthly": {
      const d = parseKey(k);
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      // "31st" also fires on the last day of shorter months
      return s.dates.some((x) => x === d.getDate() || (x > last && d.getDate() === last));
    }
    case "interval": {
      const diff = daysBetween(s.start, k);
      return diff >= 0 && diff % Math.max(1, s.every) === 0;
    }
  }
}

export function scheduleLabel(t: Daily) {
  const s = t.schedule;
  const W = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  switch (s.type) {
    case "daily":
      return "Every day";
    case "weekly":
      return s.days.length === 7 ? "Every day" : s.days.map((d) => W[d]).join(" ");
    case "monthly":
      return "Monthly: " + s.dates.map((d) => `${d}${["th", "st", "nd", "rd"][d % 10 > 3 || [11, 12, 13].includes(d) ? 0 : d % 10]}`).join(", ");
    case "interval":
      return `Every ${s.every} days`;
  }
}

// ---------------------------------------------------------------- effects

export function fx(s: GameState, text: string, kind: FxKind, color?: string) {
  s.fx.push({ id: uid(), text, kind, color });
  if (s.fx.length > 12) s.fx.splice(0, s.fx.length - 12);
}

export function log(s: GameState, icon: string, text: string) {
  s.log.unshift({ id: uid(), ts: clock(), icon, text });
  if (s.log.length > 300) s.log.length = 300;
}

/** Adds an entry to a companion's shared timeline. */
export function remember(comp: Companion, icon: string, text: string) {
  (comp.history ??= []).push({ id: uid(), ts: clock(), icon, text });
  if (comp.history.length > 200) comp.history.splice(0, comp.history.length - 200);
}

/** Everyone travelling with the hero right now. */
const team = (s: GameState) => s.companions.filter((x) => x.active);

export function day(s: GameState, k = gameToday(s.settings)): DayStats {
  return (s.stats.byDay[k] ??= { xp: 0, gold: 0, tasks: 0, ups: 0, downs: 0, dmg: 0 });
}

const attrById = (s: GameState, id: string): Attribute | undefined => s.attributes.find((a) => a.id === id);
const skillById = (s: GameState, id: string): Skill | undefined => s.skills.find((a) => a.id === id);

/** Current XP / gold multipliers from boosts. */
export function multipliers(s: GameState, now = clock()) {
  let xp = 1;
  let gold = 1;
  for (const b of s.character.boosts) {
    if (b.until <= now) continue;
    if (b.kind === "xp") xp *= b.mult;
    else gold *= b.mult;
  }
  return { xp, gold };
}

/** The reward a task actually pays out right now. */
export function effective(s: GameState, r: Reward, extra = 1): Reward {
  const m = multipliers(s);
  return {
    xp: Math.round(r.xp * extra * m.xp),
    gold: Math.round(r.gold * extra * m.gold),
    qp: r.qp ?? 0,
    attrs: { ...r.attrs },
    skills: { ...r.skills },
  };
}

/** Apply (sign = 1) or refund (sign = -1) a reward. */
function grant(s: GameState, r: Reward, sign: 1 | -1) {
  const c = s.character;
  const plus = sign > 0 ? "+" : "−";
  const d = day(s);
  c.xp += sign * r.xp;
  c.gold = Math.max(0, c.gold + sign * r.gold);
  s.stats.totalXp = Math.max(0, s.stats.totalXp + sign * r.xp);
  s.stats.goldEarned = Math.max(0, s.stats.goldEarned + sign * r.gold);
  d.xp = Math.max(0, d.xp + sign * r.xp);
  d.gold = Math.max(0, d.gold + sign * r.gold);
  if (r.xp) fx(s, `${plus}${r.xp} XP`, "xp");
  if (r.gold) fx(s, `${plus}${r.gold} gold`, "gold");
  if (r.qp) {
    c.questPoints = Math.max(0, c.questPoints + sign * r.qp);
    fx(s, `${plus}${r.qp} 🧭`, "info");
  }

  for (const [id, n] of Object.entries(r.attrs)) {
    const a = attrById(s, id);
    if (!a || !n) continue;
    const before = attrLevel(c.attrs[id] ?? 0).level;
    c.attrs[id] = Math.max(0, (c.attrs[id] ?? 0) + sign * n);
    const after = attrLevel(c.attrs[id]).level;
    fx(s, `${plus}${n} ${a.name}`, "attr", a.color);
    if (after > before) {
      fx(s, `${a.icon} ${a.name} reached Lv ${after}!`, "level", a.color);
      log(s, a.icon, `${a.name} reached level ${after}`);
    }
  }
  for (const [id, n] of Object.entries(r.skills ?? {})) {
    const k = skillById(s, id);
    if (!k || !n) continue;
    const before = skillLevel(c.skillXp[id] ?? 0).level;
    c.skillXp[id] = Math.max(0, (c.skillXp[id] ?? 0) + sign * n);
    const after = skillLevel(c.skillXp[id]).level;
    fx(s, `${plus}${n} ${k.name} XP`, "attr", k.color);
    if (after > before) {
      fx(s, `${k.icon} ${k.name} skill reached Lv ${after}!`, "level", k.color);
      log(s, k.icon, `${k.name} skill reached level ${after}`);
    }
  }

  while (c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level);
    c.level++;
    c.hp = c.maxHp;
    c.statPoints += 3;
    fx(s, `Level up! You are now level ${c.level}`, "level");
    log(s, "⭐", `Reached level ${c.level}. Health restored, +3 stat points.`);
    s.popups.push({ kind: "levelUp", level: c.level });
  }
  while (c.xp < 0 && c.level > 1) {
    c.level--;
    c.xp += xpToNext(c.level);
    c.statPoints = Math.max(0, c.statPoints - 3);
  }
  c.xp = Math.max(0, c.xp);
}

export function hurt(s: GameState, amount: number) {
  if (amount <= 0) return;
  const c = s.character;
  c.hp = Math.max(0, c.hp - amount);
  day(s).dmg += amount;
  fx(s, `−${amount} HP`, "hp");
  if (c.hp <= 0) {
    const lost = Math.floor(c.gold * 0.1);
    c.gold -= lost;
    c.xp = 0;
    c.hp = c.maxHp;
    s.stats.faints++;
    fx(s, `You fainted! Lost this level's XP and ${lost} gold.`, "bad");
    log(s, "💀", `Fainted. Lost level progress and ${lost} gold.`);
  }
}

function addItem(s: GameState, id: string, n = 1) {
  const inv = s.character.inventory;
  inv[id] = (inv[id] ?? 0) + n;
  if (inv[id] <= 0) delete inv[id];
}

/** Chance of a crafting material when a task is completed. */
function maybeDrop(s: GameState, d: Difficulty, rnd = random) {
  if (rnd() > DIFFICULTIES[d].drop) return;
  const roll = rnd();
  const id = roll < 0.55 ? "dust" : roll < 0.7 ? "cloth" : roll < 0.82 ? "hide" : roll < 0.94 ? "ore" : "crystal";
  if (!isLive(id)) return;
  addItem(s, id);
  fx(s, `${ITEMS[id].icon} Found ${ITEMS[id].name}`, "item");
}

// ---------------------------------------------------------------- combat stats

const lvlOf = (s: GameState, id: string) => attrLevel(s.character.attrs[id] ?? 0).level;

export function gearStats(s: GameState) {
  const t = { atk: 0, def: 0, mag: 0, hp: 0, crit: 0 };
  for (const id of Object.values(s.character.equipment)) {
    const st = id ? ITEMS[id]?.stats : undefined;
    if (!st) continue;
    t.atk += st.atk ?? 0;
    t.def += st.def ?? 0;
    t.mag += st.mag ?? 0;
    t.hp += st.hp ?? 0;
    t.crit += st.crit ?? 0;
  }
  return t;
}

/**
 * Battle stats come from level, the five default attributes (if you kept
 * them) and equipped gear.
 */
export function combatStats(s: GameState) {
  const g = gearStats(s);
  const L = s.character.level;
  return {
    atk: 5 + L + 2 * lvlOf(s, "str") + g.atk,
    mag: 3 + L + 2 * lvlOf(s, "int") + g.mag,
    def: 1 + Math.floor(L / 2) + 2 * lvlOf(s, "vit") + g.def,
    maxHp: 60 + 4 * L + 8 * lvlOf(s, "vit") + g.hp,
    crit: Math.min(50, 5 + 2 * lvlOf(s, "spi") + g.crit),
    mana: 12 + 3 * lvlOf(s, "spi") + Math.floor(L / 2),
    goldBonus: 1 + 0.05 * lvlOf(s, "cha"),
  };
}

// ---------------------------------------------------------------- market

export const marketPrice = (id: string) => Math.round(ITEMS[id].price * 1.25);
export const sellPrice = (id: string) => Math.max(1, Math.floor(ITEMS[id].price * 0.4));

// ---------------------------------------------------------------- day rollover

/**
 * Runs once per new day: dailies due on the last active day that weren't done
 * cost HP;
 * streaks break; checklists reset.
 */
export function cron(s: GameState, now = clock()) {
  const today = gameToday(s.settings, now);
  if (!s.lastCron) {
    s.lastCron = today;
    log(s, "🗺️", "Your adventure begins.");
    return;
  }
  if (s.lastCron >= today) return;

  const last = s.lastCron;
  let from = last;
  if (daysBetween(from, today) > 90) from = addDays(today, -90);

  let damage = 0;
  const missed: string[] = [];
  for (const t of s.tasks) {
    if (t.kind !== "daily") continue;
    if (perClick(t)) {
      for (const k of Object.keys(t.counts)) if (daysBetween(k, today) > 90) delete t.counts[k];
      continue;
    }
    const created = gameToday(s.settings, t.createdAt);
    for (let d = from; d < today; d = addDays(d, 1)) {
      if (d < created || !isDueOn(t, d) || t.history.includes(d)) continue;
      t.streak = 0;
      if (d === last && !s.settings.restMode) {
        damage += t.hpPenalty;
        missed.push(t.title);
      }
    }
    t.checklist.forEach((i) => (i.done = false));
    t.awarded = null;
    t.progress = 0;
    t.progressOn = null;
    if (t.history.length > 120) t.history = t.history.slice(-120);
  }

  if (missed.length) {
    log(s, "🌙", `New day. Missed ${missed.length} daily(s): ${missed.join(", ")}.`);
    fx(s, `Missed dailies yesterday: ${missed.join(", ")}`, "bad");
    hurt(s, damage);
  } else {
    log(s, "🌅", s.settings.restMode ? "New day (resting)." : "New day. No dailies missed.");
  }

  s.character.boosts = s.character.boosts.filter((b) => b.until > now);
  for (const k of Object.keys(s.stats.byDay)) if (daysBetween(k, today) > 400) delete s.stats.byDay[k];
  s.lastCron = today;
}

// ---------------------------------------------------------------- achievements

function checkAchievements(s: GameState) {
  for (const a of ACHIEVEMENTS) {
    if (s.achievements[a.id] || !a.check(s)) continue;
    s.achievements[a.id] = clock();
    s.character.gold += a.gold;
    log(s, a.icon, `Achievement unlocked: ${a.name}${a.gold ? ` (+${a.gold} gold)` : ""}`);
    s.popups.push({ kind: "achievement", id: a.id });
  }
}

// ---------------------------------------------------------------- actions

export type Action =
  | { type: "load"; state: GameState }
  | { type: "cron"; now: number }
  /** changed: the only fields to replace when it exists */
  | { type: "saveTask"; task: Task; changed?: string[] }
  | { type: "deleteTask"; id: string }
  /** to: the wanted state; without it, the opposite of the current one (same for the other toggles) */
  | { type: "toggleDaily"; id: string; to?: boolean }
  | { type: "dailyStep"; id: string; delta: 1 | -1 }
  | { type: "toggleTodo"; id: string; to?: boolean }
  | { type: "toggleCheck"; taskId: string; itemId: string; to?: boolean }
  | { type: "clearDoneTodos" }
  | { type: "saveSection"; section: TodoSection }
  | { type: "deleteSection"; id: string }
  | { type: "foldLoose"; to?: boolean }
  /** before: id of the section to land in front of, null = last */
  | { type: "moveSection"; id: string; before: string | null }
  /** before: id of the to-do to land in front of, null = end of the list; done: move between Active and Completed */
  | { type: "moveTodo"; id: string; section: string; before?: string | null; done?: boolean }
  | { type: "saveShopItem"; item: ShopItem; changed?: string[] }
  | { type: "deleteShopItem"; id: string }
  | { type: "buy"; id: string }
  | { type: "updateCharacter"; patch: Partial<Pick<Character, "name" | "motto" | "avatar" | "banner" | "maxHp" | "title">> }
  | { type: "setAppearance"; appearance: Appearance }
  /** replace/patch the AI look; `reset` clears the outfit gallery (new description or model) */
  | { type: "setAi"; patch: Partial<AiLook>; reset?: boolean }
  /** a finished hero picture for an outfit */
  | { type: "aiImage"; outfitKey: string; image: string; prompt?: string }
  /** show an already generated outfit picture */
  | { type: "aiShow"; outfitKey: string }
  | { type: "addCustomItem"; item: ItemDef; equip?: boolean }
  /** create or edit an item in the catalog (built-ins are stored as an edited copy) */
  | { type: "saveItem"; item: ItemDef; give?: boolean }
  /** remove an item from the world: catalog, bag, equipment and other recipes */
  | { type: "deleteItem"; id: string }
  /** undo edits to / deletion of a built-in item */
  | { type: "resetItem"; id: string }
  | { type: "postNotices"; notices: Omit<QuestNotice, "id">[] }
  | { type: "discardNotice"; id: string }
  | { type: "takeQuest"; id: string }
  /** at: the questPoint it belongs to; ignored when the quest is elsewhere (same for the other quest actions) */
  | { type: "questStep"; narration: string; effects: QuestEffect[]; choices: QuestChoice[]; end?: "won" | "failed"; at?: string }
  | { type: "questPick"; index: number; roll: number; custom?: QuestChoice; at?: string }
  | { type: "abandonQuest"; at?: string }
  /** accept or decline the current step's companion invitation */
  | { type: "answerInvite"; accept: boolean; at?: string }
  | { type: "companionEquip"; id: string; itemId: string }
  | { type: "companionUnequip"; id: string; slot: Slot }
  | { type: "companionActive"; id: string; active: boolean }
  | { type: "releaseCompanion"; id: string }
  /** a chat exchange: the hero's line, then the companion's reply */
  | { type: "companionChat"; id: string; chatId: string; text: string; reply: string }
  | { type: "deleteCompanionChat"; id: string; chatId: string }
  /** a finished companion picture for an outfit */
  | { type: "companionImage"; id: string; outfitKey: string; image: string; prompt?: string; tags?: string; base?: Companion["base"] }
  | { type: "closeQuest"; at?: string }
  | { type: "saveMonster"; monster: Monster }
  | { type: "deleteMonster"; id: string }
  | { type: "resetMonster"; id: string }
  | { type: "updateSettings"; patch: Partial<Omit<Settings, "ai">> & { ai?: Partial<AiSettings> } }
  | { type: "saveAttribute"; attr: Attribute }
  | { type: "deleteAttribute"; id: string }
  | { type: "saveSkill"; skill: Skill }
  | { type: "deleteSkill"; id: string }
  | { type: "allocate"; attrId: string }
  | { type: "promote" }
  | { type: "equip"; itemId: string }
  | { type: "unequip"; slot: Slot }
  | { type: "useItem"; itemId: string }
  | { type: "sellItem"; itemId: string }
  | { type: "buyMarket"; itemId: string }
  | { type: "craft"; itemId: string }
  | { type: "battleEnd"; monsterId: string; won: boolean; fled?: boolean; potionsUsed: number; at?: string }
  | { type: "dismissFx"; id: string }
  | { type: "dismissPopup" }
  | { type: "replace"; state: GameState }
  | { type: "finishCreation" };

/** An action with its own id and time. */
export interface Entry {
  id: string;
  ts: number;
  action: Action;
}

/** Plays an action as of its time; the same state and entry always give the same result. */
export function play(state: GameState, { id, ts, action }: Entry): GameState {
  let seed = 0;
  for (const ch of id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
  playing = { ts, id, ids: 0, seed };
  try {
    return reducer(state, action.type === "cron" ? { ...action, now: ts } : action);
  } finally {
    playing = null;
  }
}

/** Where the active quest is: which one, its scene, and what was done in that step. */
export function questPoint(s: GameState): string {
  const q = s.activeQuest;
  const step = q?.steps[q.steps.length - 1];
  return q ? [q.notice.id, q.status, q.steps.length, step?.narration, step?.picked, step?.fight?.result, step?.invite?.answer].join(":") : "";
}

/** `next`, or only its `changed` fields over `old`. */
const edited = <T extends object>(old: T, next: T, changed?: string[]): T =>
  changed ? { ...old, ...Object.fromEntries(changed.map((k) => [k, next[k as keyof T]])) } : next;

export function reducer(state: GameState, action: Action): GameState {
  if (action.type === "load" || action.type === "replace") return action.state;
  if (action.type === "dismissFx") return { ...state, fx: state.fx.filter((f) => f.id !== action.id) };
  if (action.type === "dismissPopup") return { ...state, popups: state.popups.slice(1) };

  const s: GameState = structuredClone(state);
  // Any interaction first settles a pending day change.
  cron(s, action.type === "cron" ? action.now : clock());
  const today = gameToday(s.settings);
  const c = s.character;
  const find = (id: string) => s.tasks.find((t) => t.id === id);
  const elsewhere = "at" in action && action.at !== undefined && action.at !== questPoint(s);

  switch (action.type) {
    case "cron":
      if (s.lastCron === state.lastCron) return state; // nothing happened
      break;

    case "saveTask": {
      const i = s.tasks.findIndex((t) => t.id === action.task.id);
      if (i >= 0) s.tasks[i] = edited(s.tasks[i], action.task, action.changed);
      else s.tasks.push(action.task);
      break;
    }

    case "deleteTask":
      s.tasks = s.tasks.filter((t) => t.id !== action.id);
      break;

    case "dailyStep": {
      // multi-count dailies ("3 times a day"): step progress, complete at target
      const t = find(action.id);
      if (!t || t.kind !== "daily") break;
      if (perClick(t)) {
        const n = t.counts[today] ?? 0;
        if (action.delta > 0 ? t.target > 0 && n >= t.target : n === 0) break;
        t.counts[today] = n + action.delta;
        if (t.negative) {
          if (action.delta > 0) {
            s.stats.habitDowns++;
            day(s).downs++;
            hurt(s, t.hpPenalty);
          } else c.hp = Math.min(c.maxHp, c.hp + t.hpPenalty);
        } else if (action.delta > 0) {
          s.stats.habitUps++;
          day(s).ups++;
          const r = effective(s, t.reward);
          grant(s, r, 1);
          // progress = today's highest count
          if (t.progressOn !== today) t.progress = 0;
          t.progressOn = today;
          if (n + 1 > t.progress) {
            t.progress = n + 1;
          }
        } else grant(s, effective(s, t.reward), -1);
        break;
      }
      if (t.progressOn !== today) {
        t.progress = 0;
        t.progressOn = today;
      }
      const done = t.completedOn === today;
      if (action.delta > 0 && !done) {
        t.progress = Math.min(t.target, t.progress + 1);
        if (t.progress >= t.target) return reducer(s, { type: "toggleDaily", id: t.id });
      } else if (action.delta < 0) {
        if (done) {
          const after = reducer(s, { type: "toggleDaily", id: t.id });
          const t2 = after.tasks.find((x) => x.id === t.id) as Daily;
          t2.progress = Math.max(0, t.target - 1);
          t2.progressOn = today;
          return after;
        }
        t.progress = Math.max(0, t.progress - 1);
      }
      break;
    }

    case "toggleDaily": {
      const t = find(action.id);
      if (!t || t.kind !== "daily" || action.to === (t.completedOn === today)) break;
      if (t.completedOn === today) {
        if (t.awarded) grant(s, t.awarded, -1);
        t.awarded = null;
        t.completedOn = null;
        t.history = t.history.filter((d) => d !== today);
        t.streak = Math.max(0, t.streak - 1);
        t.progress = 0;
        s.stats.tasksCompleted = Math.max(0, s.stats.tasksCompleted - 1);
        day(s).tasks = Math.max(0, day(s).tasks - 1);
      } else {
        const award = effective(s, t.reward, 1 + streakBonus(t.streak));
        const firstToday = t.lootOn !== today;
        t.completedOn = today;
        t.progress = t.target;
        t.progressOn = today;
        t.history.push(today);
        t.streak++;
        t.bestStreak = Math.max(t.bestStreak, t.streak);
        t.awarded = award;
        s.stats.tasksCompleted++;
        day(s).tasks++;
        grant(s, award, 1);
        if (firstToday) {
          t.lootOn = today;
          maybeDrop(s, t.difficulty);
        }
        if (t.streak > 1 && t.streak % 7 === 0) {
          fx(s, `🔥 ${t.streak}-day streak on "${t.title}"!`, "level");
          log(s, "🔥", `${t.streak}-day streak: ${t.title}`);
        }
      }
      break;
    }

    case "toggleTodo": {
      const t = find(action.id);
      if (!t || t.kind !== "todo" || action.to === t.done) break;
      if (t.done) {
        if (t.awarded) grant(s, t.awarded, -1);
        t.done = false;
        t.doneAt = null;
        t.awarded = null;
        s.stats.tasksCompleted = Math.max(0, s.stats.tasksCompleted - 1);
        day(s).tasks = Math.max(0, day(s).tasks - 1);
      } else {
        t.done = true;
        t.doneAt = clock();
        t.awarded = effective(s, t.reward);
        s.stats.tasksCompleted++;
        day(s).tasks++;
        grant(s, t.awarded, 1);
        if (!t.lootOn) {
          t.lootOn = today;
          maybeDrop(s, t.difficulty);
        }
        log(s, "✅", `Completed: ${t.title}`);
      }
      break;
    }

    case "toggleCheck": {
      const t = find(action.taskId);
      if (!t) break;
      const item = t.checklist.find((i) => i.id === action.itemId);
      if (item) item.done = action.to ?? !item.done;
      break;
    }

    case "clearDoneTodos":
      s.tasks = s.tasks.filter((t) => !(t.kind === "todo" && t.done));
      break;

    case "saveSection": {
      const list = (s.todoSections ??= []);
      const i = list.findIndex((x) => x.id === action.section.id);
      if (i >= 0) list[i] = action.section;
      else list.push(action.section);
      break;
    }

    case "foldLoose":
      s.looseCollapsed = action.to ?? !s.looseCollapsed;
      break;

    case "moveSection": {
      const list = (s.todoSections ??= []);
      const i = list.findIndex((x) => x.id === action.id);
      if (i < 0 || action.before === action.id) break;
      const [sec] = list.splice(i, 1);
      const j = action.before ? list.findIndex((x) => x.id === action.before) : -1;
      list.splice(j < 0 ? list.length : j, 0, sec);
      break;
    }

    case "deleteSection":
      // its to-dos are kept and drop back to "no section"
      s.todoSections = (s.todoSections ?? []).filter((x) => x.id !== action.id);
      for (const t of s.tasks) if (t.kind === "todo" && t.section === action.id) t.section = "";
      break;

    case "moveTodo": {
      const i = s.tasks.findIndex((t) => t.id === action.id);
      const t = s.tasks[i];
      if (!t || t.kind !== "todo") break;
      t.section = action.section;
      if (action.before !== undefined && action.before !== t.id) {
        s.tasks.splice(i, 1);
        const j = action.before ? s.tasks.findIndex((x) => x.id === action.before) : -1;
        s.tasks.splice(j < 0 ? s.tasks.length : j, 0, t);
      }
      // crossing panes completes / un-completes it, with the usual rewards
      if (action.done !== undefined && action.done !== t.done) return reducer(s, { type: "toggleTodo", id: t.id });
      break;
    }

    case "saveShopItem": {
      const i = s.shop.findIndex((r) => r.id === action.item.id);
      if (i >= 0) s.shop[i] = edited(s.shop[i], action.item, action.changed);
      else s.shop.push(action.item);
      break;
    }

    case "deleteShopItem":
      s.shop = s.shop.filter((r) => r.id !== action.id);
      break;

    case "buy": {
      const item = s.shop.find((r) => r.id === action.id);
      if (!item) break;
      if (c.gold < item.cost) {
        fx(s, `Not enough gold for ${item.title}`, "bad");
        break;
      }
      c.gold -= item.cost;
      s.stats.goldSpent += item.cost;
      item.timesBought++;
      fx(s, `${item.icon} Bought ${item.title} (−${item.cost} gold)`, "gold");
      log(s, item.icon || "🛒", `Bought ${item.title} for ${item.cost} gold`);
      break;
    }

    case "finishCreation":
      s.newGame = false;
      break;

    case "updateCharacter": {
      Object.assign(c, action.patch);
      c.maxHp = Math.max(1, Math.round(c.maxHp));
      c.hp = Math.min(c.hp, c.maxHp);
      break;
    }

    case "setAppearance":
      c.appearance = action.appearance;
      break;

    case "setAi": {
      const prev = c.ai ?? { description: "", tags: "", base: { top: "", bottom: "", shoes: "" }, model: "", seed: 1, image: null, outfitKey: null, gallery: {} };
      c.ai = { ...prev, ...action.patch };
      // the cached person tags were written from these; rewrite them at the next draw
      const p = action.patch;
      if (!("tags" in p) && (["description", "gender", "age"] as const).some((k) => k in p && p[k] !== prev[k])) c.ai.tags = "";
      if (action.reset) {
        c.ai.gallery = {};
        c.ai.outfitKey = null;
      }
      break;
    }

    case "aiImage":
      if (!c.ai) break;
      c.ai.gallery = { ...c.ai.gallery, [action.outfitKey]: action.image };
      c.ai.image = action.image;
      c.ai.outfitKey = action.outfitKey;
      if (action.prompt) c.ai.lastPrompt = action.prompt;
      break;

    case "aiShow":
      if (!c.ai?.gallery[action.outfitKey]) break;
      c.ai.image = c.ai.gallery[action.outfitKey];
      c.ai.outfitKey = action.outfitKey;
      break;

    case "addCustomItem": {
      const it = { ...action.item, custom: true };
      s.customItems = [...(s.customItems ?? []).filter((x) => x.id !== it.id), it];
      applyCatalog(s.customItems, s.deletedItems);
      if (action.equip && it.slot) {
        const old = c.equipment[it.slot];
        if (old) c.inventory[old] = (c.inventory[old] ?? 0) + 1;
        c.equipment[it.slot] = it.id;
      } else {
        c.inventory[it.id] = (c.inventory[it.id] ?? 0) + 1;
      }
      log(s, it.icon, `Forged ${it.name}.`);
      break;
    }

    case "saveItem": {
      const it: ItemDef = { ...action.item, custom: isBuiltIn(action.item.id) ? undefined : true };
      if (it.recipe) {
        const mats = { ...it.recipe.mats };
        delete mats[it.id]; // an item can't be its own ingredient
        it.recipe = { ...it.recipe, mats };
      }
      s.customItems = [...(s.customItems ?? []).filter((x) => x.id !== it.id), it];
      applyCatalog(s.customItems, s.deletedItems);
      if (action.give) addItem(s, it.id);
      break;
    }

    case "deleteItem": {
      const id = action.id;
      if (!ITEMS[id]) break;
      s.customItems = (s.customItems ?? []).filter((x) => x.id !== id);
      if (isBuiltIn(id)) s.deletedItems = [...new Set([...(s.deletedItems ?? []), id])];
      applyCatalog(s.customItems, s.deletedItems);
      // other recipes lose it as an ingredient
      for (const other of ITEM_LIST) {
        if (!other.recipe?.mats[id]) continue;
        const mats = { ...other.recipe.mats };
        delete mats[id];
        const edited = { ...other, recipe: { ...other.recipe, mats } };
        s.customItems = [...s.customItems.filter((x) => x.id !== other.id), edited];
      }
      applyCatalog(s.customItems, s.deletedItems);
      delete c.inventory[id];
      for (const eq of [c.equipment, ...s.companions.map((x) => x.equipment)])
        for (const slot of Object.keys(eq) as Slot[]) if (eq[slot] === id) delete eq[slot];
      break;
    }

    case "resetItem": {
      const id = action.id;
      if (!baseItem(id)) break;
      s.customItems = (s.customItems ?? []).filter((x) => x.id !== id);
      s.deletedItems = (s.deletedItems ?? []).filter((x) => x !== id);
      applyCatalog(s.customItems, s.deletedItems);
      break;
    }

    case "saveMonster": {
      const m: Monster = { ...action.monster, custom: isBuiltInMonster(action.monster.id) ? undefined : true };
      s.customMonsters = [...(s.customMonsters ?? []).filter((x) => x.id !== m.id), m];
      applyMonsters(s.customMonsters, s.deletedMonsters);
      break;
    }

    case "deleteMonster": {
      const id = action.id;
      s.customMonsters = (s.customMonsters ?? []).filter((x) => x.id !== id);
      if (isBuiltInMonster(id)) s.deletedMonsters = [...new Set([...(s.deletedMonsters ?? []), id])];
      applyMonsters(s.customMonsters, s.deletedMonsters);
      break;
    }

    case "resetMonster": {
      const id = action.id;
      if (!baseMonster(id)) break;
      s.customMonsters = (s.customMonsters ?? []).filter((x) => x.id !== id);
      s.deletedMonsters = (s.deletedMonsters ?? []).filter((x) => x !== id);
      applyMonsters(s.customMonsters, s.deletedMonsters);
      break;
    }

    case "updateSettings":
      Object.assign(s.settings, action.patch, action.patch.ai && { ai: { ...s.settings.ai, ...action.patch.ai } });
      break;

    case "saveAttribute": {
      const i = s.attributes.findIndex((a) => a.id === action.attr.id);
      if (i >= 0) s.attributes[i] = action.attr;
      else {
        s.attributes.push(action.attr);
        c.attrs[action.attr.id] ??= 0;
      }
      break;
    }

    case "deleteAttribute": {
      const id = action.id;
      s.attributes = s.attributes.filter((a) => a.id !== id);
      delete c.attrs[id];
      for (const t of s.tasks) delete t.reward.attrs[id];
      break;
    }

    case "saveSkill": {
      const i = s.skills.findIndex((a) => a.id === action.skill.id);
      if (i >= 0) s.skills[i] = action.skill;
      else {
        s.skills.push(action.skill);
        c.skillXp[action.skill.id] ??= 0;
      }
      break;
    }

    case "deleteSkill": {
      const id = action.id;
      s.skills = s.skills.filter((a) => a.id !== id);
      delete c.skillXp[id];
      for (const t of s.tasks) delete t.reward.skills[id];
      break;
    }

    case "allocate": {
      const a = attrById(s, action.attrId);
      if (!a || c.statPoints <= 0) break;
      c.statPoints--;
      grant(s, { xp: 0, gold: 0, attrs: { [a.id]: 5 }, skills: {}, qp: 0 }, 1);
      break;
    }

    case "promote": {
      const p = rankProgress(s);
      if (!p.ready || !p.next) break;
      c.rank++;
      c.title = p.next.title;
      c.statPoints += 3;
      const g = 100 * c.rank;
      c.gold += g;
      log(s, "🎖️", `Promoted to rank ${p.next.letter}: ${p.next.title}. +${g} gold, +3 stat points.`);
      break;
    }

    case "equip": {
      const item = ITEMS[action.itemId];
      if (!item?.slot || !c.inventory[item.id]) break;
      const prev = c.equipment[item.slot];
      if (prev) addItem(s, prev);
      addItem(s, item.id, -1);
      c.equipment[item.slot] = item.id;
      break;
    }

    case "unequip": {
      const prev = c.equipment[action.slot];
      if (!prev) break;
      addItem(s, prev);
      delete c.equipment[action.slot];
      break;
    }

    case "useItem": {
      const item = ITEMS[action.itemId];
      if (!item?.effect || !c.inventory[item.id]) break;
      const e = item.effect;
      if (e.heal) {
        if (c.hp >= c.maxHp) {
          fx(s, "Already at full health", "info");
          break;
        }
        c.hp = Math.min(c.maxHp, c.hp + e.heal);
        fx(s, `+${e.heal} HP`, "level");
      }
      if (e.qp) {
        c.questPoints += e.qp;
        fx(s, `+${e.qp} 🧭 Quest Points`, "info");
      }
      if (e.boost) {
        const now = clock();
        c.boosts = c.boosts.filter((b) => b.until > now);
        c.boosts.push({ kind: e.boost.kind, mult: e.boost.mult, until: now + e.boost.minutes * 60_000 });
        fx(s, `${item.icon} ${item.desc}`, "level");
      }
      addItem(s, item.id, -1);
      log(s, item.icon, `Used ${item.name}`);
      break;
    }

    case "sellItem": {
      const item = ITEMS[action.itemId];
      if (!item || !c.inventory[item.id]) break;
      addItem(s, item.id, -1);
      c.gold += sellPrice(item.id);
      fx(s, `Sold ${item.name} (+${sellPrice(item.id)} gold)`, "gold");
      break;
    }

    case "buyMarket": {
      const item = ITEMS[action.itemId];
      if (!item || marketMode(item) === "off" || (item.minRank ?? 0) > c.rank) break;
      const p = marketPrice(item.id);
      if (c.gold < p) {
        fx(s, `Not enough gold for ${item.name}`, "bad");
        break;
      }
      c.gold -= p;
      s.stats.goldSpent += p;
      addItem(s, item.id);
      fx(s, `${item.icon} Bought ${item.name}`, "item");
      log(s, item.icon, `Bought ${item.name} for ${p} gold`);
      break;
    }

    case "craft": {
      const it = ITEMS[action.itemId];
      const r = it && isLive(it.id) ? it.recipe : undefined;
      if (!r || !Object.keys(r.mats).every(isLive)) break;
      const ok = c.gold >= r.gold && Object.entries(r.mats).every(([id, n]) => (c.inventory[id] ?? 0) >= n);
      if (!ok) {
        fx(s, "Missing materials or gold", "bad");
        break;
      }
      c.gold -= r.gold;
      for (const [id, n] of Object.entries(r.mats)) addItem(s, id, -n);
      addItem(s, it.id, r.qty);
      s.stats.itemsCrafted++;
      fx(s, `⚒️ Crafted ${r.qty > 1 ? r.qty + "× " : ""}${it.name}`, "item");
      log(s, "⚒️", `Crafted ${it.name}`);
      break;
    }

    case "postNotices": {
      const top = Math.min(QUEST_RANKS.length - 1, c.rank + 1);
      for (const n of action.notices) s.questBoard.push({ ...n, id: uid(), rank: Math.max(0, Math.min(top, Math.round(n.rank) || 0)) });
      break;
    }

    case "discardNotice":
      s.questBoard = s.questBoard.filter((n) => n.id !== action.id);
      break;

    case "takeQuest": {
      const n = s.questBoard.find((x) => x.id === action.id);
      if (!n || s.activeQuest?.status === "running" || n.rank > c.rank + 1) break;
      const cost = QUEST_RANKS[n.rank].cost;
      if (c.questPoints < cost) break;
      c.questPoints -= cost;
      s.questBoard = s.questBoard.filter((x) => x.id !== n.id);
      s.activeQuest = { notice: n, steps: [], bonusGold: 0, bonusXp: 0, status: "running" };
      log(s, "🧭", `Took the quest "${n.title}".`);
      break;
    }

    case "questStep": {
      const q = s.activeQuest;
      if (!q || q.status !== "running" || elsewhere) break;
      const step: QuestStep = { narration: action.narration, effects: [], choices: action.choices, made: [] };
      for (const e of clampEffects(s, q, action.effects)) {
        applyQuestEffect(s, q, step, e);
        step.effects.push(e);
      }
      q.steps.push(step);
      const end = action.end ?? (q.steps.length >= MAX_STEPS ? "won" : undefined);
      // nothing to click and nothing to fight (e.g. the fight was dropped): let the story move on
      if (!end && !step.fight && !step.choices.length) step.choices = [{ text: "Continue" }];
      if (end) {
        step.choices = [];
        delete step.fight; // the story is over; a fight it named never happens
        finishQuest(s, q, end);
      }
      break;
    }

    case "questPick": {
      const q = s.activeQuest;
      const step = q?.steps[q.steps.length - 1];
      if (!q || elsewhere || q.status !== "running" || !step || step.picked !== undefined || (step.fight && !step.fight.result) || (step.invite && !step.invite.answer)) break;
      let index = action.index;
      if (action.custom) {
        // player-written action: a check on a stat that doesn't exist is dropped
        const text = action.custom.text.trim().slice(0, 300);
        if (!text) break;
        const check = action.custom.check && statLevelOf(s, action.custom.check.stat) ? action.custom.check : undefined;
        step.choices.push({ text, check });
        index = step.choices.length - 1;
      }
      const choice = step.choices[index];
      if (!choice) break;
      step.picked = index;
      if (choice.check) {
        const chance = checkChance(statLevelOf(s, choice.check.stat)?.level ?? 0, choice.check.difficulty);
        step.roll = { stat: choice.check.stat, chance, roll: action.roll, passed: action.roll <= chance };
      }
      break;
    }

    case "answerInvite": {
      const q = s.activeQuest;
      // also after the quest ended: "she asks to come along" is a natural last step
      const inv = q?.steps[q.steps.length - 1]?.invite;
      if (!inv || inv.answer || elsewhere) break;
      inv.answer = action.accept ? "accepted" : "declined";
      if (!action.accept) break;
      const { answer: _, ...spec } = inv;
      s.companions.push({
        ...spec, id: uid(), active: false, equipment: {}, tags: "", base: { top: "", bottom: "", shoes: "" },
        seed: Math.floor(random() * 1e9), image: null, outfitKey: null, gallery: {},
      });
      log(s, "🤝", `${spec.name} joined you.`);
      remember(s.companions[s.companions.length - 1], "🤝", `Met during "${q!.notice.title}" and joined you.`);
      fx(s, `🤝 ${spec.name} joined you`, "info");
      break;
    }

    case "companionEquip": {
      const comp = s.companions.find((x) => x.id === action.id);
      const item = ITEMS[action.itemId];
      if (!comp || !item?.slot || !c.inventory[item.id]) break;
      const prev = comp.equipment[item.slot];
      if (prev) addItem(s, prev);
      addItem(s, item.id, -1);
      comp.equipment[item.slot] = item.id;
      remember(comp, "🎁", `You gave them ${item.name}.`);
      showCachedOutfit(comp);
      break;
    }

    case "companionUnequip": {
      const comp = s.companions.find((x) => x.id === action.id);
      const prev = comp?.equipment[action.slot];
      if (!comp || !prev) break;
      addItem(s, prev);
      delete comp.equipment[action.slot];
      showCachedOutfit(comp);
      break;
    }

    case "companionActive": {
      const comp = s.companions.find((x) => x.id === action.id);
      if (!comp) break;
      if (action.active && !comp.active && s.companions.filter((x) => x.active).length >= MAX_ACTIVE_COMPANIONS) break;
      comp.active = action.active;
      break;
    }

    case "releaseCompanion": {
      const comp = s.companions.find((x) => x.id === action.id);
      if (!comp) break;
      for (const id of Object.values(comp.equipment)) if (id) addItem(s, id);
      s.companions = s.companions.filter((x) => x.id !== comp.id);
      log(s, "👋", `${comp.name} went their own way.`);
      break;
    }

    case "companionChat": {
      const comp = s.companions.find((x) => x.id === action.id);
      if (!comp) break;
      const ts = clock();
      const chats = (comp.chats ??= []);
      let chat = chats.find((x) => x.id === action.chatId);
      // a new chat is only saved once its first message is sent
      if (!chat) chats.push((chat = { id: action.chatId, started: ts, msgs: [] }));
      chat.msgs.push({ me: true, text: action.text, ts }, { me: false, text: action.reply, ts });
      if (chat.msgs.length > 100) chat.msgs.splice(0, chat.msgs.length - 100);
      if (chats.length > 50) chats.splice(0, chats.length - 50);
      break;
    }

    case "deleteCompanionChat": {
      const comp = s.companions.find((x) => x.id === action.id);
      if (comp?.chats) comp.chats = comp.chats.filter((x) => x.id !== action.chatId);
      break;
    }

    case "companionImage": {
      const comp = s.companions.find((x) => x.id === action.id);
      if (!comp) break;
      comp.gallery = { ...comp.gallery, [action.outfitKey]: action.image };
      comp.image = action.image;
      comp.outfitKey = action.outfitKey;
      if (action.prompt) comp.lastPrompt = action.prompt;
      if (action.tags) comp.tags = action.tags;
      if (action.base) comp.base = action.base;
      break;
    }

    case "abandonQuest":
      if (elsewhere) break;
      if (s.activeQuest?.status === "running") {
        log(s, "🏳️", `Abandoned the quest "${s.activeQuest.notice.title}".`);
        for (const comp of team(s)) remember(comp, "🏳️", `Turned back from "${s.activeQuest.notice.title}" together.`);
      }
      s.activeQuest = null;
      break;

    case "closeQuest":
      if (!elsewhere && s.activeQuest?.status !== "running") s.activeQuest = null;
      break;

    case "battleEnd": {
      const fight = !elsewhere && s.activeQuest?.status === "running" ? s.activeQuest.steps[s.activeQuest.steps.length - 1]?.fight : undefined;
      if (fight && fight.monsterId === action.monsterId && !fight.result) fight.result = action.won ? "won" : action.fled ? "fled" : "lost";
      const m = MONSTERS[action.monsterId];
      if (!m) break;
      if (action.potionsUsed) addItem(s, "potion", -Math.min(action.potionsUsed, c.inventory.potion ?? 0));
      if (action.won) {
        s.stats.battlesWon++;
        const gold = Math.round(m.gold * combatStats(s).goldBonus);
        const r = effective(s, { xp: m.xp, gold, attrs: {}, skills: {}, qp: 0 });
        grant(s, r, 1);
        const loot: string[] = [];
        for (const [id, chance] of m.drops) {
          if (isLive(id) && random() < chance) {
            addItem(s, id);
            loot.push(`${ITEMS[id].icon} ${ITEMS[id].name}`);
          }
        }
        // rare equipment drop
        if (random() < 0.06) {
          const pool = ITEM_LIST.filter((i) => i.kind === "equip" && (i.minRank ?? 0) <= c.rank + 1 && marketMode(i) !== "off");
          const it = pool[Math.floor(random() * pool.length)];
          if (it) {
            addItem(s, it.id);
            loot.push(`${it.icon} ${it.name} (${it.rarity})`);
          }
        }
        log(s, m.emoji, `Defeated ${m.name}.`);
        for (const comp of team(s)) remember(comp, m.emoji, `Defeated ${m.name} together.`);
        s.popups.push({ kind: "loot", title: `${m.emoji} ${m.name} defeated!`, lines: [`+${r.xp} XP`, `+${r.gold} gold`, ...loot] });
      } else if (!action.fled) {
        s.stats.battlesLost++;
        log(s, m.emoji, `Lost a battle to ${m.name}.`);
        for (const comp of team(s)) remember(comp, m.emoji, `Lost a battle to ${m.name} together.`);
        hurt(s, 5);
      }
      break;
    }
  }
  checkAchievements(s);
  return s;
}

// ---------------------------------------------------------------- quests

export const MAX_ACTIVE_COMPANIONS = 2;
const COMPANION_SLOTS: Slot[] = ["head", "torso", "legs", "feet", "weapon", "offhand"];

/** Identifies a companion's outfit; same format as the hero's outfitKey. */
export const companionOutfitKey = (comp: Companion) => COMPANION_SLOTS.map((k) => comp.equipment[k] ?? "-").join("|");

/** After a gear change: show the picture already drawn for this outfit, if any. */
function showCachedOutfit(comp: Companion) {
  const key = companionOutfitKey(comp);
  if (!comp.gallery[key]) return;
  comp.image = comp.gallery[key];
  comp.outfitKey = key;
}

const RARITY_PRICE: Record<ItemDef["rarity"], number> = { common: 20, uncommon: 50, rare: 120, epic: 300, legendary: 800 };

/** Applies one already-clamped effect of a quest step. */
function applyQuestEffect(s: GameState, q: ActiveQuest, step: QuestStep, e: QuestEffect) {
  const c = s.character;
  const none = { xp: 0, gold: 0, attrs: {}, skills: {}, qp: 0 };
  if (e.type === "giveItem" || e.type === "createItem") q.items = (q.items ?? 0) + 1;
  switch (e.type) {
    case "hp":
      if (e.amount < 0) hurt(s, -e.amount); // clamped above 0, so never faints
      else {
        c.hp = Math.min(c.maxHp, c.hp + e.amount);
        fx(s, `+${e.amount} HP`, "level");
      }
      break;
    case "gold":
      grant(s, { ...none, gold: e.amount }, 1);
      q.bonusGold += e.amount;
      break;
    case "xp":
      grant(s, { ...none, xp: e.amount }, 1);
      q.bonusXp += e.amount;
      break;
    case "giveItem":
      addItem(s, e.itemId, e.qty);
      fx(s, `${ITEMS[e.itemId].icon} ${ITEMS[e.itemId].name}${e.qty > 1 ? ` ×${e.qty}` : ""}`, "item");
      break;
    case "createItem": {
      const it = e.item;
      const item: ItemDef = {
        id: `q_${uid().slice(0, 8)}`, name: it.name, icon: it.emoji || "✨", kind: it.kind, rarity: it.rarity, price: RARITY_PRICE[it.rarity],
        desc: it.desc, iconPrompt: it.iconPrompt, custom: true, fromQuest: true, market: "off",
        ...(it.kind === "equip" && { slot: it.slot, stats: it.stats }),
        ...(e.recipe && { recipe: { qty: 1, gold: e.recipe.gold, mats: e.recipe.mats } }),
      };
      s.customItems = [...(s.customItems ?? []), item];
      applyCatalog(s.customItems, s.deletedItems);
      step.made!.push({ kind: "item", id: item.id });
      if (e.give) {
        addItem(s, item.id);
        fx(s, `${item.icon} Found: ${item.name}`, "item");
      } else if (e.recipe) fx(s, `📜 Recipe: ${item.name}`, "item");
      break;
    }
    case "fight": {
      let id = e.monsterId;
      if (e.newMonster) {
        const m: Monster = { ...e.newMonster, emoji: e.newMonster.emoji || "👾", id: `qm_${uid().slice(0, 8)}`, custom: true, fromQuest: true };
        s.customMonsters = [...(s.customMonsters ?? []), m];
        applyMonsters(s.customMonsters, s.deletedMonsters);
        step.made!.push({ kind: "monster", id: m.id });
        id = m.id;
      }
      if (id) step.fight = { monsterId: id };
      break;
    }
    case "recruit":
      step.invite = { ...e.recruit };
      break;
  }
}

function finishQuest(s: GameState, q: ActiveQuest, end: "won" | "failed") {
  q.status = end;
  const lines: string[] = [];
  const gold = q.steps.flatMap((st) => st.effects).reduce((a, e) => a + (e.type === "gold" ? e.amount : 0), 0);
  const xp = q.steps.flatMap((st) => st.effects).reduce((a, e) => a + (e.type === "xp" ? e.amount : 0), 0);
  if (end === "won") {
    const r = QUEST_RANKS[q.notice.rank];
    const reward = effective(s, { xp: r.baseXp, gold: Math.round(r.baseGold * combatStats(s).goldBonus), attrs: {}, skills: {}, qp: 0 });
    grant(s, reward, 1);
    s.stats.questsCompleted++;
    lines.push(`+${reward.xp + xp} XP`, `+${reward.gold + gold} gold`);
  } else if (gold || xp) lines.push(`+${xp} XP`, `+${gold} gold`);
  for (const st of q.steps) {
    for (const e of st.effects) if (e.type === "giveItem" && ITEMS[e.itemId]) lines.push(`${ITEMS[e.itemId].icon} ${ITEMS[e.itemId].name}${e.qty > 1 ? ` ×${e.qty}` : ""}`);
    for (const m of st.made ?? []) {
      const it = m.kind === "item" ? ITEMS[m.id] : undefined;
      if (it) lines.push(`${it.icon} ${it.name}${it.recipe && !st.effects.some((e) => e.type === "createItem" && e.give && e.item.name === it.name) ? " (recipe)" : ""}`);
    }
  }
  log(s, end === "won" ? "🏆" : "💔", `${end === "won" ? "Completed" : "Failed"} the quest "${q.notice.title}".`);
  for (const comp of team(s)) remember(comp, end === "won" ? "🏆" : "💔", `${end === "won" ? "Completed" : "Failed"} "${q.notice.title}" together.`);
  s.popups.push({ kind: "loot", title: `${end === "won" ? "🏆 Quest complete" : "💔 Quest failed"}: ${q.notice.title}`, lines: lines.length ? lines : ["Nothing gained this time."] });
}

// ---------------------------------------------------------------- factories

export function newTask(kind: Task["kind"], title: string): Task {
  const base = {
    id: uid(),
    title,
    notes: "",
    difficulty: "easy" as Difficulty,
    reward: presetReward("easy"),
    createdAt: clock(),
    category: "",
    bg: null,
  };
  switch (kind) {
    case "daily":
      return {
        ...base,
        kind,
        schedule: { type: "daily" },
        target: 1,
        progress: 0,
        progressOn: null,
        time: null,
        hpPenalty: DIFFICULTIES.easy.hp,
        checklist: [],
        completedOn: null,
        streak: 0,
        bestStreak: 0,
        history: [],
        counts: {},
        awarded: null,
      };
    case "todo":
      return {
        ...base,
        kind,
        due: null,
        priority: "medium",
        checklist: [],
        done: false,
        doneAt: null,
        awarded: null,
      };
  }
}

export function newShopItem(): ShopItem {
  return { id: uid(), title: "", notes: "", cost: 20, icon: "🎁", timesBought: 0 };
}

export const RANK_OF = (s: GameState) => RANKS[s.character.rank] ?? RANKS[0];
