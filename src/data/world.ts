// Monsters, zones, bosses, ranks and achievements.
import type { GameState } from "../types";

export interface Monster {
  id: string;
  name: string;
  emoji: string;
  level: number;
  hp: number;
  atk: number;
  def: number;
  xp: number;
  gold: number;
  /** [item id, chance 0..1] */
  drops: [string, number][];
}

export interface Zone {
  id: string;
  name: string;
  minLevel: number;
  tint: string;
  monsters: Monster[];
}

export const ZONES: Zone[] = [
  {
    id: "meadow", name: "Mossy Meadow", minLevel: 1, tint: "#2f5a40",
    monsters: [
      { id: "grub", name: "Gloom Grub", emoji: "🐛", level: 1, hp: 30, atk: 5, def: 1, xp: 12, gold: 6, drops: [["dust", 0.6], ["cloth", 0.3]] },
      { id: "rat", name: "Pantry Rat", emoji: "🐀", level: 2, hp: 38, atk: 6, def: 2, xp: 15, gold: 8, drops: [["hide", 0.4], ["dust", 0.4]] },
      { id: "bat", name: "Snooze Bat", emoji: "🦇", level: 3, hp: 44, atk: 8, def: 2, xp: 19, gold: 9, drops: [["fang", 0.25], ["dust", 0.5]] },
    ],
  },
  {
    id: "woods", name: "Whispering Woods", minLevel: 5, tint: "#3d4f2a",
    monsters: [
      { id: "wolf", name: "Distraction Wolf", emoji: "🐺", level: 5, hp: 70, atk: 12, def: 4, xp: 32, gold: 15, drops: [["hide", 0.6], ["fang", 0.4]] },
      { id: "boar", name: "Tusk Boar", emoji: "🐗", level: 6, hp: 85, atk: 13, def: 6, xp: 38, gold: 17, drops: [["hide", 0.7], ["ore", 0.2]] },
      { id: "spider", name: "Web of Excuses", emoji: "🕷️", level: 8, hp: 80, atk: 16, def: 4, xp: 44, gold: 20, drops: [["cloth", 0.6], ["crystal", 0.12]] },
    ],
  },
  {
    id: "crypt", name: "Sunken Crypt", minLevel: 10, tint: "#3a3550",
    monsters: [
      { id: "skeleton", name: "Bone Clerk", emoji: "💀", level: 10, hp: 120, atk: 20, def: 8, xp: 62, gold: 28, drops: [["ore", 0.5], ["dust", 0.6]] },
      { id: "shambler", name: "Burnout Shambler", emoji: "🧟", level: 12, hp: 150, atk: 22, def: 9, xp: 74, gold: 32, drops: [["cloth", 0.5], ["crystal", 0.2]] },
      { id: "wisp", name: "Regret Wisp", emoji: "👻", level: 14, hp: 130, atk: 27, def: 6, xp: 82, gold: 36, drops: [["crystal", 0.35], ["goldbar", 0.08]] },
    ],
  },
  {
    id: "peaks", name: "Ember Peaks", minLevel: 18, tint: "#5a3426",
    monsters: [
      { id: "ogre", name: "Grudge Ogre", emoji: "👹", level: 18, hp: 230, atk: 32, def: 14, xp: 120, gold: 55, drops: [["ore", 0.7], ["fang", 0.5]] },
      { id: "scorpion", name: "Magma Scorpion", emoji: "🦂", level: 20, hp: 210, atk: 38, def: 12, xp: 132, gold: 60, drops: [["crystal", 0.4], ["goldbar", 0.15]] },
      { id: "drake", name: "Ember Drake", emoji: "🐉", level: 23, hp: 300, atk: 42, def: 16, xp: 170, gold: 80, drops: [["scale", 0.35], ["goldbar", 0.25]] },
    ],
  },
  {
    id: "spire", name: "Void Spire", minLevel: 28, tint: "#2a2340",
    monsters: [
      { id: "oni", name: "Void Oni", emoji: "👺", level: 28, hp: 380, atk: 52, def: 20, xp: 230, gold: 110, drops: [["scale", 0.4], ["crystal", 0.5]] },
      { id: "kraken", name: "Abyss Kraken", emoji: "🦑", level: 32, hp: 460, atk: 58, def: 22, xp: 280, gold: 130, drops: [["scale", 0.5], ["goldbar", 0.35]] },
      { id: "nightlord", name: "The Night Owl", emoji: "🧛", level: 36, hp: 520, atk: 66, def: 26, xp: 340, gold: 160, drops: [["scale", 0.6], ["goldbar", 0.5]] },
    ],
  },
];

export const MONSTERS: Record<string, Monster> = Object.fromEntries(
  ZONES.flatMap((z) => z.monsters).map((m) => [m.id, m]),
);

// ------------------------------------------------------------------ bosses

/** Bosses are fought by doing real tasks over several days. */
export interface Boss {
  id: string;
  name: string;
  emoji: string;
  hp: number;
  /** HP you lose per missed daily while this boss is active */
  rage: number;
  minRank: number;
  desc: string;
  xp: number;
  gold: number;
  loot: string[];
}

export const BOSSES: Boss[] = [
  { id: "hydra", name: "The Procrastination Hydra", emoji: "🐍", hp: 250, rage: 2, minRank: 0, desc: "Every task you put off grows another head.", xp: 150, gold: 80, loot: ["potion", "potion", "ore", "crystal"] },
  { id: "wraith", name: "Doomscroll Wraith", emoji: "👻", hp: 450, rage: 3, minRank: 1, desc: "Feeds on idle thumbs and endless feeds.", xp: 260, gold: 140, loot: ["scroll", "crystal", "crystal", "spartan"] },
  { id: "golem", name: "Sloth Golem", emoji: "🗿", hp: 700, rage: 4, minRank: 2, desc: "Unmovable, until you start moving.", xp: 400, gold: 220, loot: ["elixir", "goldbar", "goldbar", "plate"] },
  { id: "chaos", name: "Chaos Imp Swarm", emoji: "👺", hp: 1000, rage: 5, minRank: 3, desc: "Thrives in messy rooms and messier calendars.", xp: 600, gold: 320, loot: ["scale", "scale", "goldbar", "archstaff"] },
  { id: "dragon", name: "Elder Burnout Dragon", emoji: "🐉", hp: 1600, rage: 7, minRank: 4, desc: "Only steady, sustainable effort can topple it.", xp: 1000, gold: 600, loot: ["scale", "scale", "scale", "goldbar", "herosword"] },
];

// ------------------------------------------------------------------ ranks

export interface Rank {
  letter: string;
  title: string;
  color: string;
  req: { level: number; tasks: number; streak: number; achievements: number; bosses: number };
}

export const RANKS: Rank[] = [
  { letter: "F", title: "Awakened", color: "#9a9893", req: { level: 1, tasks: 0, streak: 0, achievements: 0, bosses: 0 } },
  { letter: "E", title: "Apprentice", color: "#8fb3d9", req: { level: 3, tasks: 15, streak: 3, achievements: 2, bosses: 0 } },
  { letter: "D", title: "Adept", color: "#6fd39a", req: { level: 6, tasks: 50, streak: 7, achievements: 5, bosses: 0 } },
  { letter: "C", title: "Vanguard", color: "#4fd1c5", req: { level: 10, tasks: 120, streak: 14, achievements: 9, bosses: 1 } },
  { letter: "B", title: "Champion", color: "#5fa8e0", req: { level: 16, tasks: 250, streak: 21, achievements: 14, bosses: 2 } },
  { letter: "A", title: "Paragon", color: "#b48ae6", req: { level: 24, tasks: 500, streak: 30, achievements: 19, bosses: 3 } },
  { letter: "S", title: "Ascendant", color: "#e9b44c", req: { level: 35, tasks: 1000, streak: 60, achievements: 24, bosses: 5 } },
];

export function rankProgress(s: GameState) {
  const next = RANKS[s.character.rank + 1];
  const best = Math.max(0, ...s.tasks.map((t) => (t.kind === "daily" ? t.bestStreak : 0)));
  const have = {
    level: s.character.level,
    tasks: s.stats.tasksCompleted,
    streak: best,
    achievements: Object.keys(s.achievements).length,
    bosses: s.stats.bossesDefeated,
  };
  if (!next) return { next: null, have, items: [], ready: false, score: 100 };
  const labels = { level: "Character level", tasks: "Tasks completed", streak: "Best daily streak", achievements: "Achievements", bosses: "Bosses defeated" };
  const items = (Object.keys(labels) as (keyof typeof labels)[])
    .filter((k) => next.req[k] > 0)
    .map((k) => ({ key: k, label: labels[k], have: have[k], need: next.req[k], pct: Math.min(1, have[k] / next.req[k]) }));
  const score = Math.round((items.reduce((a, i) => a + i.pct, 0) / Math.max(1, items.length)) * 100);
  return { next, have, items, ready: items.every((i) => i.have >= i.need), score };
}

// ------------------------------------------------------------------ achievements

export interface Achievement {
  id: string;
  name: string;
  icon: string;
  desc: string;
  gold: number;
  check: (s: GameState) => boolean;
}

const bestStreak = (s: GameState) => Math.max(0, ...s.tasks.map((t) => (t.kind === "daily" ? t.bestStreak : 0)));
const attrMax = (s: GameState) => Math.max(0, ...Object.values(s.character.attrs));
const owned = (s: GameState) => Object.values(s.character.inventory).reduce((a, b) => a + b, 0);

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first_step", name: "First Step", icon: "👣", desc: "Complete your first task.", gold: 10, check: (s) => s.stats.tasksCompleted >= 1 },
  { id: "ten_tasks", name: "Getting Things Done", icon: "✅", desc: "Complete 10 tasks.", gold: 20, check: (s) => s.stats.tasksCompleted >= 10 },
  { id: "fifty_tasks", name: "Workhorse", icon: "🐎", desc: "Complete 50 tasks.", gold: 50, check: (s) => s.stats.tasksCompleted >= 50 },
  { id: "two_hundred", name: "Unstoppable", icon: "🚂", desc: "Complete 200 tasks.", gold: 120, check: (s) => s.stats.tasksCompleted >= 200 },
  { id: "thousand", name: "Living Legend", icon: "🏛️", desc: "Complete 1000 tasks.", gold: 500, check: (s) => s.stats.tasksCompleted >= 1000 },
  { id: "streak3", name: "Warming Up", icon: "🔥", desc: "Reach a 3-day streak.", gold: 15, check: (s) => bestStreak(s) >= 3 },
  { id: "streak7", name: "One Week Strong", icon: "📆", desc: "Reach a 7-day streak.", gold: 40, check: (s) => bestStreak(s) >= 7 },
  { id: "streak30", name: "Iron Will", icon: "🧲", desc: "Reach a 30-day streak.", gold: 150, check: (s) => bestStreak(s) >= 30 },
  { id: "streak100", name: "Centurion", icon: "💯", desc: "Reach a 100-day streak.", gold: 500, check: (s) => bestStreak(s) >= 100 },
  { id: "lvl5", name: "Rising", icon: "🌱", desc: "Reach level 5.", gold: 30, check: (s) => s.character.level >= 5 },
  { id: "lvl10", name: "Seasoned", icon: "🌿", desc: "Reach level 10.", gold: 80, check: (s) => s.character.level >= 10 },
  { id: "lvl25", name: "Veteran", icon: "🌳", desc: "Reach level 25.", gold: 250, check: (s) => s.character.level >= 25 },
  { id: "habit25", name: "Creature of Habit", icon: "🔁", desc: "Tap good habits 25 times.", gold: 25, check: (s) => s.stats.habitUps >= 25 },
  { id: "habit250", name: "Second Nature", icon: "♾️", desc: "Tap good habits 250 times.", gold: 120, check: (s) => s.stats.habitUps >= 250 },
  { id: "attr10", name: "Specialist", icon: "🎯", desc: "Get any attribute to 50 points.", gold: 40, check: (s) => attrMax(s) >= 50 },
  { id: "skill5", name: "Practitioner", icon: "🛠️", desc: "Get any skill to level 5.", gold: 40, check: (s) => Object.values(s.character.skillXp).some((x) => x >= 750) },
  { id: "gold500", name: "Moneybags", icon: "💰", desc: "Earn 500 gold in total.", gold: 0, check: (s) => s.stats.goldEarned >= 500 },
  { id: "spender", name: "Treat Yourself", icon: "🎁", desc: "Spend 200 gold.", gold: 20, check: (s) => s.stats.goldSpent >= 200 },
  { id: "first_win", name: "Monster Slayer", icon: "⚔️", desc: "Win your first battle.", gold: 20, check: (s) => s.stats.battlesWon >= 1 },
  { id: "wins25", name: "Battle-Hardened", icon: "🗡️", desc: "Win 25 battles.", gold: 100, check: (s) => s.stats.battlesWon >= 25 },
  { id: "boss1", name: "Giant Killer", icon: "🏆", desc: "Defeat a boss.", gold: 60, check: (s) => s.stats.bossesDefeated >= 1 },
  { id: "boss3", name: "Nemesis of Sloth", icon: "👑", desc: "Defeat 3 bosses.", gold: 200, check: (s) => s.stats.bossesDefeated >= 3 },
  { id: "crafter", name: "Tinkerer", icon: "⚒️", desc: "Craft an item.", gold: 15, check: (s) => s.stats.itemsCrafted >= 1 },
  { id: "crafter10", name: "Artisan", icon: "🏺", desc: "Craft 10 items.", gold: 60, check: (s) => s.stats.itemsCrafted >= 10 },
  { id: "hoarder", name: "Hoarder", icon: "🎒", desc: "Hold 50 items at once.", gold: 30, check: (s) => owned(s) >= 50 },
  { id: "dq1", name: "Quest Accepted", icon: "📜", desc: "Clear a Daily Quest.", gold: 15, check: (s) => s.stats.dailyQuestsCleared >= 1 },
  { id: "dq30", name: "Dutiful", icon: "🗓️", desc: "Clear 30 Daily Quests.", gold: 150, check: (s) => s.stats.dailyQuestsCleared >= 30 },
  { id: "rankD", name: "Rank D", icon: "🎖️", desc: "Get promoted to rank D.", gold: 50, check: (s) => s.character.rank >= 2 },
  { id: "rankB", name: "Rank B", icon: "🏅", desc: "Get promoted to rank B.", gold: 200, check: (s) => s.character.rank >= 4 },
  { id: "survivor", name: "Back on Your Feet", icon: "💀", desc: "Faint once and keep going.", gold: 10, check: (s) => s.stats.faints >= 1 },
];
