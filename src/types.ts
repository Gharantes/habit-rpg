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

/** What completing a task (or tapping a positive habit) grants. */
export interface Reward {
  xp: number;
  gold: number;
  /** attribute id -> points */
  attrs: Record<string, number>;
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
}

/** Repeatable action: tap + for good, − for bad, as often as you like. */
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
  | { type: "weekly"; days: number[] } // 0 = Sunday
  | { type: "interval"; every: number; start: string };

/** Recurring task; missing it on a due day costs HP. */
export interface Daily extends TaskBase {
  kind: "daily";
  schedule: Schedule;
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

export interface ShopItem {
  id: string;
  title: string;
  notes: string;
  cost: number;
  icon: string;
  timesBought: number;
}

export interface Character {
  name: string;
  motto: string;
  avatar: string | null;
  banner: string | null;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  gold: number;
  /** attribute id -> total points */
  attrs: Record<string, number>;
}

export interface Settings {
  /** Hour (0-23) at which a new day starts, for night owls. */
  dayStartHour: number;
  /** While resting, missed dailies cost no HP. */
  restMode: boolean;
}

export interface LogEntry {
  id: string;
  ts: number;
  icon: string;
  text: string;
}

export interface Stats {
  tasksCompleted: number;
  totalXp: number;
  goldEarned: number;
  goldSpent: number;
  habitUps: number;
  habitDowns: number;
  faints: number;
}

export type FxKind = "xp" | "gold" | "attr" | "hp" | "level" | "info" | "bad";

/** Transient on-screen notification; never saved. */
export interface Fx {
  id: string;
  text: string;
  kind: FxKind;
  color?: string;
}

export interface GameState {
  version: 1;
  character: Character;
  attributes: Attribute[];
  tasks: Task[];
  shop: ShopItem[];
  settings: Settings;
  lastCron: string | null;
  log: LogEntry[];
  stats: Stats;
  fx: Fx[];
}
