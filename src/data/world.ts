// Ranks and achievements.
import type { GameState } from "../types";

// ------------------------------------------------------------------ ranks

export interface Rank {
  letter: string;
  title: string;
  color: string;
  req: { level: number; tasks: number; streak: number; achievements: number; quests: number };
}

export const RANKS: Rank[] = [
  { letter: "F", title: "Awakened", color: "#9a9893", req: { level: 1, tasks: 0, streak: 0, achievements: 0, quests: 0 } },
  { letter: "E", title: "Apprentice", color: "#8fb3d9", req: { level: 3, tasks: 15, streak: 3, achievements: 2, quests: 0 } },
  { letter: "D", title: "Adept", color: "#6fd39a", req: { level: 6, tasks: 50, streak: 7, achievements: 5, quests: 0 } },
  { letter: "C", title: "Vanguard", color: "#4fd1c5", req: { level: 10, tasks: 120, streak: 14, achievements: 9, quests: 1 } },
  { letter: "B", title: "Champion", color: "#5fa8e0", req: { level: 16, tasks: 250, streak: 21, achievements: 14, quests: 2 } },
  { letter: "A", title: "Paragon", color: "#b48ae6", req: { level: 24, tasks: 500, streak: 30, achievements: 19, quests: 3 } },
  { letter: "S", title: "Ascendant", color: "#e9b44c", req: { level: 35, tasks: 1000, streak: 60, achievements: 24, quests: 5 } },
];

export function rankProgress(s: GameState) {
  const next = RANKS[s.character.rank + 1];
  const best = Math.max(0, ...s.tasks.map((t) => (t.kind === "daily" ? t.bestStreak : 0)));
  const have = {
    level: s.character.level,
    tasks: s.stats.tasksCompleted,
    streak: best,
    achievements: Object.keys(s.achievements).length,
    quests: s.stats.questsCompleted,
  };
  if (!next) return { next: null, have, items: [], ready: false, score: 100 };
  const labels = { level: "Character level", tasks: "Tasks completed", streak: "Best daily streak", achievements: "Achievements", quests: "Quests completed" };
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
  { id: "quest1", name: "First Quest", icon: "🧭", desc: "Complete a quest.", gold: 60, check: (s) => s.stats.questsCompleted >= 1 },
  { id: "quest10", name: "Guild Regular", icon: "📜", desc: "Complete 10 quests.", gold: 200, check: (s) => s.stats.questsCompleted >= 10 },
  { id: "crafter", name: "Tinkerer", icon: "⚒️", desc: "Craft an item.", gold: 15, check: (s) => s.stats.itemsCrafted >= 1 },
  { id: "crafter10", name: "Artisan", icon: "🏺", desc: "Craft 10 items.", gold: 60, check: (s) => s.stats.itemsCrafted >= 10 },
  { id: "hoarder", name: "Hoarder", icon: "🎒", desc: "Hold 50 items at once.", gold: 30, check: (s) => owned(s) >= 50 },
  { id: "rankD", name: "Rank D", icon: "🎖️", desc: "Get promoted to rank D.", gold: 50, check: (s) => s.character.rank >= 2 },
  { id: "rankB", name: "Rank B", icon: "🏅", desc: "Get promoted to rank B.", gold: 200, check: (s) => s.character.rank >= 4 },
  { id: "survivor", name: "Back on Your Feet", icon: "💀", desc: "Faint once and keep going.", gold: 10, check: (s) => s.stats.faints >= 1 },
];
