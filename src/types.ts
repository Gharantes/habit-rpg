import type { ItemDef, ItemStats, Rarity } from "./data/items";
import type { Monster } from "./data/monsters";
import type { Entry } from "./game";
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
  /** quest points, spent to take quests on the Battle page */
  qp: number;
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
  /** day loot was last granted, so check-uncheck can't farm it */
  lootOn?: string | null;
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
  /** completions needed per due day; 0 = no limit (every click pays) */
  target: number;
  /** each click costs hpPenalty instead of paying; never penalised for skipping */
  negative?: boolean;
  /** history chart for no-limit dailies, named like schedule types */
  chart?: "daily" | "weekly" | "monthly";
  /** date key -> clicks that day (no-limit / negative dailies) */
  counts: Record<string, number>;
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
  /** id of the TodoSection it sits under; "" = no section */
  section?: string;
}

/** A foldable heading on the To-Dos page that groups to-dos. */
export interface TodoSection {
  id: string;
  title: string;
  collapsed: boolean;
}

export type Task = Daily | Todo;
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
  /** spent to take quests; no cap */
  questPoints: number;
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
  /** free text, e.g. "female"; added to the picture prompt */
  gender?: string;
  age?: number;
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
  /** writing style for quest notices and narration */
  questTone: string;
  /** instructions for the guild board; {style} and {maxRank} are filled in */
  questNoticePrompt: string;
  /** instructions for each quest step; {style} and {maxSteps} are filled in */
  questStepPrompt: string;
  autoOnEquip: boolean;
  /** draw items and monsters that quests create with ComfyUI, right away */
  drawQuestCreations?: boolean;
  iconModel: string;
}

export interface Settings {
  /** Hour (0-23) at which a new day starts, for night owls. */
  dayStartHour: number;
  /** While resting, missed dailies cost no HP. */
  restMode: boolean;
  ai?: AiSettings;
}

// ------------------------------------------------------------ quests

/** A notice on the quest board, written by Claude. Cost comes from the rank, never from Claude. */
export interface QuestNotice {
  id: string;
  title: string;
  /** index into RANKS (F = 0) */
  rank: number;
  summary: string;
  /** the opening situation Claude starts the quest from */
  hook: string;
}

export interface QuestChoice {
  text: string;
  /** attribute or skill id; difficulty on the same level scale as the hero's stats */
  check?: { stat: string; difficulty: number };
}

export interface NewItemSpec {
  name: string;
  emoji: string;
  kind: "equip" | "consumable" | "material";
  slot?: Slot;
  rarity: Rarity;
  desc: string;
  stats?: ItemStats;
  iconPrompt: string;
}

export interface NewMonsterSpec {
  name: string;
  emoji: string;
  level: number;
  hp: number;
  atk: number;
  def: number;
  xp: number;
  gold: number;
  desc: string;
  iconPrompt: string;
  drops: [string, number][];
}

/** What a quest step does to the hero or the world; the game clamps every one. */
export type QuestEffect =
  | { type: "hp"; amount: number }
  | { type: "gold"; amount: number }
  | { type: "xp"; amount: number }
  | { type: "giveItem"; itemId: string; qty: number }
  | { type: "createItem"; item: NewItemSpec; give: boolean; recipe?: { gold: number; mats: Record<string, number> } }
  | { type: "fight"; monsterId?: string; newMonster?: NewMonsterSpec }
  | { type: "recruit"; recruit: RecruitSpec };

/** Someone the narrator introduces who offers to join the hero. */
export interface RecruitSpec {
  name: string;
  /** AI-written: temperament, manner of speaking, what they want */
  personality: string;
  /** plain description of how they look (no clothing) */
  looks: string;
  gender?: string;
  age?: number;
}

/** An ally who joined during a quest. Picture fields work like the hero's AiLook. */
export interface Companion extends RecruitSpec {
  id: string;
  /** travels on quests (at most MAX_ACTIVE_COMPANIONS) */
  active: boolean;
  equipment: Partial<Record<Slot, string>>;
  /** expanded prompt tags for the person; "" until first drawn */
  tags: string;
  base: { top: string; bottom: string; shoes: string };
  seed: number;
  image: string | null;
  outfitKey: string | null;
  /** outfit key -> image file */
  gallery: Record<string, string>;
  lastPrompt?: string;
  /** what the hero and this companion went through together, oldest first; missing in older saves */
  history?: LogEntry[];
  /** separate conversations with the hero, oldest first */
  chats?: CompanionChat[];
}

export interface CompanionChat {
  id: string;
  started: number;
  /** oldest first */
  msgs: { me: boolean; text: string; ts: number }[];
}

export interface QuestStep {
  narration: string;
  /** as applied (after clamping); created things carry their new ids in `made` */
  effects: QuestEffect[];
  choices: QuestChoice[];
  picked?: number;
  roll?: { stat: string; chance: number; roll: number; passed: boolean };
  fight?: { monsterId: string; result?: "won" | "lost" | "fled" };
  /** ids of items/monsters this step created */
  made?: { kind: "item" | "monster"; id: string }[];
  /** someone offered to join; choices wait until it's answered */
  invite?: RecruitSpec & { answer?: "accepted" | "declined" };
}

export interface ActiveQuest {
  notice: QuestNotice;
  steps: QuestStep[];
  /** bonus gold/XP already given, counted against the rank's cap */
  bonusGold: number;
  bonusXp: number;
  /** item effects (gifts, new items, recipes) used so far; missing in older saves */
  items?: number;
  status: "running" | "won" | "failed";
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
  /** quests finished successfully */
  questsCompleted: number;
  itemsCrafted: number;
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

export interface SyncInfo {
  /** which game it is on the service */
  id: string;
  /** the service's version this save has; empty before the first */
  version: string;
  /** what was done since */
  pending: Entry[];
}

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
  /** achievement id -> unlocked at */
  achievements: Record<string, number>;
  /** the player's own items, plus their edited copies of built-in items (same id) */
  customItems?: ItemDef[];
  /** built-in item ids the player deleted */
  deletedItems?: string[];
  /** the player's own monsters, plus edited copies of built-ins (same id) */
  customMonsters?: Monster[];
  /** built-in monster ids the player deleted */
  deletedMonsters?: string[];
  /** notices on the Battle page's quest board */
  questBoard: QuestNotice[];
  /** the quest being played (or just finished, until closed) */
  activeQuest: ActiveQuest | null;
  /** allies met on quests */
  companions: Companion[];
  /** headings on the To-Dos page, in display order */
  todoSections?: TodoSection[];
  /** the "No section" group on the To-Dos page is folded */
  looseCollapsed?: boolean;
  /** fresh game: the character creation screen is still to be shown */
  newGame?: boolean;
  /** how this save stands to the one on the sync service; missing when it isn't there */
  sync?: SyncInfo;
  fx: Fx[];
  popups: Popup[];
}
