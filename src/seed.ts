import { DIFFICULTIES, newTask, presetReward, uid } from "./game";
import type { Attribute, Daily, GameState, Habit, Task, Todo } from "./types";

export const DEFAULT_ATTRIBUTES: Attribute[] = [
  { id: "str", name: "Strength", short: "STR", color: "#e0685f", icon: "💪" },
  { id: "int", name: "Intellect", short: "INT", color: "#5fa8e0", icon: "🧠" },
  { id: "vit", name: "Vitality", short: "VIT", color: "#6fd39a", icon: "🌿" },
  { id: "spi", name: "Spirit", short: "SPI", color: "#b48ae6", icon: "✨" },
  { id: "cha", name: "Charisma", short: "CHA", color: "#e9b44c", icon: "🎭" },
];

function habit(title: string, attr: string | null, up = true, down = false): Habit {
  const t = newTask("habit", title) as Habit;
  t.up = up;
  t.down = down;
  t.reward = presetReward("easy", attr ? { [attr]: 1 } : {});
  return t;
}

function daily(title: string, attr: string, d: keyof typeof DIFFICULTIES, notes = ""): Daily {
  const t = newTask("daily", title) as Daily;
  t.difficulty = d;
  t.notes = notes;
  t.hpPenalty = DIFFICULTIES[d].hp;
  t.reward = presetReward(d, { [attr]: 1 });
  return t;
}

export function makeInitialState(): GameState {
  const tasks: Task[] = [
    habit("Drink a glass of water", "vit"),
    habit("Practice an instrument (15 min)", "spi"),
    { ...habit("Doomscrolling", null, false, true), hpPenalty: 3 },
    daily("Workout", "str", "medium", "Any movement counts. Bonus for sweat."),
    daily("Read 20 pages", "int", "easy"),
    daily("Meditate 10 minutes", "spi", "easy"),
  ];
  const todo = newTask("todo", "Plan the week") as Todo;
  todo.reward = presetReward("easy", { int: 1 });
  todo.checklist = [
    { id: uid(), text: "Review last week", done: false },
    { id: uid(), text: "Pick 3 priorities", done: false },
  ];
  tasks.push(todo);

  return {
    version: 1,
    character: {
      name: "Adventurer",
      motto: "Small steps, every day.",
      avatar: null,
      banner: null,
      level: 1,
      xp: 0,
      hp: 50,
      maxHp: 50,
      gold: 0,
      attrs: Object.fromEntries(DEFAULT_ATTRIBUTES.map((a) => [a.id, 0])),
    },
    attributes: DEFAULT_ATTRIBUTES.map((a) => ({ ...a })),
    tasks,
    shop: [
      { id: uid(), title: "Watch an episode", notes: "", cost: 20, icon: "📺", timesBought: 0 },
      { id: uid(), title: "Fancy coffee", notes: "", cost: 35, icon: "☕", timesBought: 0 },
      { id: uid(), title: "Order takeout", notes: "", cost: 80, icon: "🍜", timesBought: 0 },
      { id: uid(), title: "Lazy afternoon", notes: "Guilt-free.", cost: 150, icon: "🛋️", timesBought: 0 },
    ],
    settings: { dayStartHour: 0, restMode: false },
    lastCron: null,
    log: [],
    stats: {
      tasksCompleted: 0,
      totalXp: 0,
      goldEarned: 0,
      goldSpent: 0,
      habitUps: 0,
      habitDowns: 0,
      faints: 0,
    },
    fx: [],
  };
}
