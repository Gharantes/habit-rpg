import type { ItemDef } from "./data/items";
export type Difficulty = "trivial" | "easy" | "medium" | "hard";
export type Priority = "low" | "medium" | "high";

export interface Attribute {
  id: string;
  name: string;
  /** 3-letter label for chips, e.g. STR */
  short: string;
  color: string;
  icon: string;
}

/** A trainable skill (Programming, Cooking…). Gains XP from tasks and levels up. */
export interface Skill {
  id: string;
  name: string;
  icon: string;
  color: string;
}

/** What completing a task (or tapping a positive habit) grants. */
export interface Reward {
  xp: number;
  gold: number;
  /** attribute id -> points */
  attrs: Record<string, number>;
  /** skill id -> skill XP */
  skills: Record<string, number>;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

interface TaskBase {
  id: string;
  title: string;
  notes: string;
  difficulty: Difficulty;
  reward: Reward;
  createdAt: number;
  category: string;
  /** small JPEG data URL shown behind the card */
  bg: string | null;
  /** day energy/loot/boss damage were last granted, so check-uncheck can't farm them */
  lootOn?: string | null;
}

/** Repeatable action / counter: tap + for good, − for bad, as often as you like. */
export interface Habit extends TaskBase {
  kind: "habit";
  up: boolean;
  down: boolean;
  /** HP lost when tapping − */
  hpPenalty: number;
  /** date key -> taps that day */
  log: Record<string, { up: number; down: number }>;
}

export type Schedule =
  | { type: "daily" }
  | { type: "weekly"; days: number[] } // 0 = Sunday
  | { type: "monthly"; dates: number[] } // 1..31
  | { type: "interval"; every: number; start: string };

/** Recurring task; missing it on a due day costs HP. */
export interface Daily extends TaskBase {
  kind: "daily";
  schedule: Schedule;
  /** completions needed per due day */
  target: number;
  /** completions so far on `progressOn` */
  progress: number;
  progressOn: string | null;
  /** optional "HH:MM" working time */
  time: string | null;
  hpPenalty: number;
  checklist: ChecklistItem[];
  completedOn: string | null;
  streak: number;
  bestStreak: number;
  /** date keys on which it was completed */
  history: string[];
  /** exact reward granted today, so unchecking can refund it */
  awarded: Reward | null;
}

/** One-off task. */
export interface Todo extends TaskBase {
  kind: "todo";
  due: string | null;
  priority: Priority;
  checklist: ChecklistItem[];
  done: boolean;
  doneAt: number | null;
  awarded: Reward | null;
}

export type Task = Habit | Daily | Todo;
export type TaskKind = Task["kind"];

/** A real-life reward the player defines and buys with gold. */
export interface ShopItem {
  id: string;
  title: string;
  notes: string;
  cost: number;
  icon: string;
  timesBought: number;
}

// ------------------------------------------------------------ hero & items

export type BodyType = "male" | "female";
export type Slot = "head" | "torso" | "legs" | "feet" | "weapon" | "offhand";

export interface Appearance {
  bodyType: BodyType;
  skin: string;
  hairStyle: string;
  hairColor: string;
  eyeColor: string;
}

export interface Boost {
  kind: "xp" | "gold";
  mult: number;
  until: number;
}

export interface Character {
  name: string;
  motto: string;
  /** uploaded portrait; when null the paper-doll is shown */
  avatar: string | null;
  banner: string | null;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  gold: number;
  energy: number;
  maxEnergy: number;
  /** attribute id -> total points */
  attrs: Record<string, number>;
  /** skill id -> total skill XP */
  skillXp: Record<string, number>;
  /** unspent points earned on level up; each adds 5 points to an attribute */
  statPoints: number;
  /** index into RANKS */
  rank: number;
  title: string;
  appearance: Appearance;
  equipment: Partial<Record<Slot, string>>;
  /** item id -> count */
  inventory: Record<string, number>;
  boosts: Boost[];
  /** AI-generated look (ComfyUI); when it has an image it replaces the pixel hero */
  ai?: AiLook;
}

/** The hero as described by the player and drawn by a local image model. */
export interface AiLook {
  /** the player's own words */
  description: string;
  /** expanded prompt tags for the person (no clothing) */
  tags: string;
  /** what they wear in each slot when nothing is equipped */
  base: { top: string; bottom: string; shoes: string };
  /** ComfyUI checkpoint used for the hero */
  model: string;
  /** kept fixed so outfits stay close to each other */
  seed: number;
  image: string | null;
  outfitKey: string | null;
  /** outfit key -> image file, so taking an item off is instant */
  gallery: Record<string, string>;
  /** the last full prompt sent to the image model (shown for transparency) */
  lastPrompt?: string;
}

export interface AiSettings {
  comfyUrl: string;
  /** .bat that starts ComfyUI */
  launcher: string;
  /** "code": the Claude subscription via Claude Code (claude -p); "api": an API key with credits */
  claudeVia: "code" | "api";
  claudeKey: string;
  claudeModel: string;
  /** art-style words added to every image prompt */
  style: string;
  autoOnEquip: boolean;
  iconModel: string;
}

export interface Settings {
  /** Hour (0-23) at which a new day starts, for night owls. */
  dayStartHour: number;
  /** While resting, missed dailies/daily quest cost no HP. */
  restMode: boolean;
  dailyQuestEnabled: boolean;
  ai?: AiSettings;
}

// ------------------------------------------------------------ daily quest

/** auto kinds are tracked from what you do; "manual" is a counter you bump. */
export type QuestMetric = "tasks" | "xp" | "habitUps" | "manual";

export interface QuestObjective {
  id: string;
  title: string;
  metric: QuestMetric;
  target: number;
}

export interface DailyQuestState {
  date: string;
  /** manual objective id -> count */
  manual: Record<string, number>;
  claimed: boolean;
}

/** Set when yesterday's daily quest failed; halves rewards until today's is cleared. */
export interface Penalty {
  since: string;
}

// ------------------------------------------------------------ bosses

export interface ActiveBoss {
  bossId: string;
  hp: number;
  startedOn: string;
}

// ------------------------------------------------------------ log & stats

export interface LogEntry {
  id: string;
  ts: number;
  icon: string;
  text: string;
}

export interface DayStats {
  xp: number;
  gold: number;
  tasks: number;
  ups: number;
  downs: number;
  dmg: number;
}

export interface Stats {
  tasksCompleted: number;
  totalXp: number;
  goldEarned: number;
  goldSpent: number;
  habitUps: number;
  habitDowns: number;
  faints: number;
  battlesWon: number;
  battlesLost: number;
  bossesDefeated: number;
  itemsCrafted: number;
  dailyQuestsCleared: number;
  /** date key -> totals */
  byDay: Record<string, DayStats>;
}

export type FxKind = "xp" | "gold" | "attr" | "hp" | "level" | "info" | "bad" | "item";

/** Transient on-screen notification; never saved. */
export interface Fx {
  id: string;
  text: string;
  kind: FxKind;
  color?: string;
}

/** A modal the game wants to show (rank promotion, achievement…); never saved. */
export type Popup =
  | { kind: "achievement"; id: string }
  | { kind: "levelUp"; level: number }
  | { kind: "loot"; title: string; lines: string[] };

export interface GameState {
  version: 2;
  character: Character;
  attributes: Attribute[];
  skills: Skill[];
  tasks: Task[];
  shop: ShopItem[];
  settings: Settings;
  lastCron: string | null;
  log: LogEntry[];
  stats: Stats;
  dailyQuest: { objectives: QuestObjective[]; today: DailyQuestState };
  penalty: Penalty | null;
  boss: ActiveBoss | null;
  /** achievement id -> unlocked at */
  achievements: Record<string, number>;
  /** date key the market was last stocked, and what it holds */
  market: { date: string; items: string[] };
  /** equipment the player designed with AI */
  customItems?: ItemDef[];
  fx: Fx[];
  popups: Popup[];
}
