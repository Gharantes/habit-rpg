import type {
  Attribute,
  Character,
  Daily,
  Difficulty,
  FxKind,
  GameState,
  Reward,
  Settings,
  ShopItem,
  Task,
} from "./types";

export const uid = () => crypto.randomUUID();

// ---------------------------------------------------------------- tuning

export const DIFFICULTIES: Record<
  Difficulty,
  { label: string; xp: number; gold: number; attr: number; hp: number }
> = {
  trivial: { label: "Trivial", xp: 5, gold: 1, attr: 1, hp: 1 },
  easy: { label: "Easy", xp: 10, gold: 2, attr: 1, hp: 2 },
  medium: { label: "Medium", xp: 20, gold: 4, attr: 2, hp: 4 },
  hard: { label: "Hard", xp: 35, gold: 7, attr: 3, hp: 7 },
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

/** Daily streaks boost XP and gold by 2% per day, capped at +50%. */
export const streakBonus = (streak: number) => Math.min(streak * 0.02, 0.5);

export function presetReward(d: Difficulty, attrs: Record<string, number> = {}): Reward {
  const p = DIFFICULTIES[d];
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(attrs)) if (v > 0) out[k] = p.attr;
  return { xp: p.xp, gold: p.gold, attrs: out };
}

// ---------------------------------------------------------------- dates

const pad = (n: number) => String(n).padStart(2, "0");
export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const gameToday = (s: Settings, now = Date.now()) =>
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

export function isDueOn(t: Daily, k: string) {
  if (t.schedule.type === "weekly") return t.schedule.days.includes(parseKey(k).getDay());
  const diff = daysBetween(t.schedule.start, k);
  return diff >= 0 && diff % Math.max(1, t.schedule.every) === 0;
}

// ---------------------------------------------------------------- effects

function fx(s: GameState, text: string, kind: FxKind, color?: string) {
  s.fx.push({ id: uid(), text, kind, color });
  if (s.fx.length > 12) s.fx.splice(0, s.fx.length - 12);
}

function log(s: GameState, icon: string, text: string) {
  s.log.unshift({ id: uid(), ts: Date.now(), icon, text });
  if (s.log.length > 300) s.log.length = 300;
}

const attrById = (s: GameState, id: string): Attribute | undefined =>
  s.attributes.find((a) => a.id === id);

/** Apply (sign = 1) or refund (sign = -1) a reward. */
function grant(s: GameState, r: Reward, sign: 1 | -1) {
  const c = s.character;
  const plus = sign > 0 ? "+" : "−";
  c.xp += sign * r.xp;
  c.gold = Math.max(0, c.gold + sign * r.gold);
  s.stats.totalXp = Math.max(0, s.stats.totalXp + sign * r.xp);
  s.stats.goldEarned = Math.max(0, s.stats.goldEarned + sign * r.gold);
  if (r.xp) fx(s, `${plus}${r.xp} XP`, "xp");
  if (r.gold) fx(s, `${plus}${r.gold} gold`, "gold");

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

  while (c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level);
    c.level++;
    c.hp = c.maxHp;
    fx(s, `Level up! You are now level ${c.level}`, "level");
    log(s, "⭐", `Reached level ${c.level}. Health restored.`);
  }
  while (c.xp < 0 && c.level > 1) {
    c.level--;
    c.xp += xpToNext(c.level);
  }
  c.xp = Math.max(0, c.xp);
}

function hurt(s: GameState, amount: number) {
  if (amount <= 0) return;
  const c = s.character;
  c.hp = Math.max(0, c.hp - amount);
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

/** Scale a task's reward by its streak bonus. */
function scaled(r: Reward, mult: number): Reward {
  return {
    xp: Math.round(r.xp * mult),
    gold: Math.round(r.gold * mult),
    attrs: { ...r.attrs },
  };
}

// ---------------------------------------------------------------- day rollover

/**
 * Runs once per new day: dailies due on the last active day that weren't done
 * cost HP; streaks break for any missed due day; checklists reset.
 */
export function cron(s: GameState, now = Date.now()) {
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
    if (t.kind === "habit") {
      for (const k of Object.keys(t.log)) if (daysBetween(k, today) > 90) delete t.log[k];
      continue;
    }
    if (t.kind !== "daily") continue;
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
    if (t.history.length > 120) t.history = t.history.slice(-120);
  }

  if (missed.length) {
    log(s, "🌙", `New day. Missed ${missed.length} daily(s): ${missed.join(", ")}.`);
    fx(s, `Missed dailies yesterday: ${missed.join(", ")}`, "bad");
    hurt(s, damage);
  } else {
    log(s, "🌅", s.settings.restMode ? "New day (resting)." : "New day. No dailies missed.");
  }
  s.lastCron = today;
}

// ---------------------------------------------------------------- actions

export type Action =
  | { type: "load"; state: GameState }
  | { type: "cron"; now: number }
  | { type: "saveTask"; task: Task }
  | { type: "deleteTask"; id: string }
  | { type: "habit"; id: string; dir: "up" | "down" }
  | { type: "toggleDaily"; id: string }
  | { type: "toggleTodo"; id: string }
  | { type: "toggleCheck"; taskId: string; itemId: string }
  | { type: "clearDoneTodos" }
  | { type: "saveShopItem"; item: ShopItem }
  | { type: "deleteShopItem"; id: string }
  | { type: "buy"; id: string }
  | { type: "updateCharacter"; patch: Partial<Character> }
  | { type: "updateSettings"; patch: Partial<Settings> }
  | { type: "saveAttribute"; attr: Attribute }
  | { type: "deleteAttribute"; id: string }
  | { type: "dismissFx"; id: string }
  | { type: "replace"; state: GameState };

export function reducer(state: GameState, action: Action): GameState {
  if (action.type === "load" || action.type === "replace") return action.state;
  if (action.type === "dismissFx") {
    return { ...state, fx: state.fx.filter((f) => f.id !== action.id) };
  }

  const s: GameState = structuredClone(state);
  // Any interaction first settles a pending day change.
  cron(s, action.type === "cron" ? action.now : Date.now());
  const today = gameToday(s.settings);
  const find = (id: string) => s.tasks.find((t) => t.id === id);

  switch (action.type) {
    case "cron":
      if (s.lastCron === state.lastCron) return state; // nothing happened
      break;

    case "saveTask": {
      const i = s.tasks.findIndex((t) => t.id === action.task.id);
      if (i >= 0) s.tasks[i] = action.task;
      else s.tasks.push(action.task);
      break;
    }

    case "deleteTask":
      s.tasks = s.tasks.filter((t) => t.id !== action.id);
      break;

    case "habit": {
      const t = find(action.id);
      if (!t || t.kind !== "habit") break;
      const day = (t.log[today] ??= { up: 0, down: 0 });
      if (action.dir === "up") {
        day.up++;
        s.stats.habitUps++;
        grant(s, t.reward, 1);
      } else {
        day.down++;
        s.stats.habitDowns++;
        hurt(s, t.hpPenalty);
      }
      break;
    }

    case "toggleDaily": {
      const t = find(action.id);
      if (!t || t.kind !== "daily") break;
      if (t.completedOn === today) {
        if (t.awarded) grant(s, t.awarded, -1);
        t.awarded = null;
        t.completedOn = null;
        t.history = t.history.filter((d) => d !== today);
        t.streak = Math.max(0, t.streak - 1);
        s.stats.tasksCompleted = Math.max(0, s.stats.tasksCompleted - 1);
      } else {
        const award = scaled(t.reward, 1 + streakBonus(t.streak));
        t.completedOn = today;
        t.history.push(today);
        t.streak++;
        t.bestStreak = Math.max(t.bestStreak, t.streak);
        t.awarded = award;
        s.stats.tasksCompleted++;
        grant(s, award, 1);
        if (t.streak > 1 && t.streak % 7 === 0) {
          fx(s, `🔥 ${t.streak}-day streak on "${t.title}"!`, "level");
          log(s, "🔥", `${t.streak}-day streak: ${t.title}`);
        }
      }
      break;
    }

    case "toggleTodo": {
      const t = find(action.id);
      if (!t || t.kind !== "todo") break;
      if (t.done) {
        if (t.awarded) grant(s, t.awarded, -1);
        t.done = false;
        t.doneAt = null;
        t.awarded = null;
        s.stats.tasksCompleted = Math.max(0, s.stats.tasksCompleted - 1);
      } else {
        t.done = true;
        t.doneAt = Date.now();
        t.awarded = { ...t.reward, attrs: { ...t.reward.attrs } };
        s.stats.tasksCompleted++;
        grant(s, t.awarded, 1);
        log(s, "✅", `Completed: ${t.title}`);
      }
      break;
    }

    case "toggleCheck": {
      const t = find(action.taskId);
      if (!t || t.kind === "habit") break;
      const item = t.checklist.find((i) => i.id === action.itemId);
      if (item) item.done = !item.done;
      break;
    }

    case "clearDoneTodos":
      s.tasks = s.tasks.filter((t) => !(t.kind === "todo" && t.done));
      break;

    case "saveShopItem": {
      const i = s.shop.findIndex((r) => r.id === action.item.id);
      if (i >= 0) s.shop[i] = action.item;
      else s.shop.push(action.item);
      break;
    }

    case "deleteShopItem":
      s.shop = s.shop.filter((r) => r.id !== action.id);
      break;

    case "buy": {
      const item = s.shop.find((r) => r.id === action.id);
      if (!item) break;
      if (s.character.gold < item.cost) {
        fx(s, `Not enough gold for ${item.title}`, "bad");
        break;
      }
      s.character.gold -= item.cost;
      s.stats.goldSpent += item.cost;
      item.timesBought++;
      fx(s, `${item.icon} Bought ${item.title} (−${item.cost} gold)`, "gold");
      log(s, item.icon || "🛒", `Bought ${item.title} for ${item.cost} gold`);
      break;
    }

    case "updateCharacter": {
      Object.assign(s.character, action.patch);
      const c = s.character;
      c.maxHp = Math.max(1, Math.round(c.maxHp));
      c.hp = Math.min(c.hp, c.maxHp);
      break;
    }

    case "updateSettings":
      Object.assign(s.settings, action.patch);
      break;

    case "saveAttribute": {
      const i = s.attributes.findIndex((a) => a.id === action.attr.id);
      if (i >= 0) s.attributes[i] = action.attr;
      else {
        s.attributes.push(action.attr);
        s.character.attrs[action.attr.id] ??= 0;
      }
      break;
    }

    case "deleteAttribute": {
      const id = action.id;
      s.attributes = s.attributes.filter((a) => a.id !== id);
      delete s.character.attrs[id];
      for (const t of s.tasks) delete t.reward.attrs[id];
      break;
    }
  }
  return s;
}

// ---------------------------------------------------------------- task factory

export function newTask(kind: Task["kind"], title: string): Task {
  const base = {
    id: uid(),
    title,
    notes: "",
    difficulty: "easy" as Difficulty,
    reward: presetReward("easy"),
    createdAt: Date.now(),
  };
  switch (kind) {
    case "habit":
      return { ...base, kind, up: true, down: false, hpPenalty: DIFFICULTIES.easy.hp, log: {} };
    case "daily":
      return {
        ...base,
        kind,
        schedule: { type: "weekly", days: [0, 1, 2, 3, 4, 5, 6] },
        hpPenalty: DIFFICULTIES.easy.hp,
        checklist: [],
        completedOn: null,
        streak: 0,
        bestStreak: 0,
        history: [],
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
