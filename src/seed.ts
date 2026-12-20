import { STARTER_EQUIPMENT } from "./data/items";
import { DIFFICULTIES, newTask, presetReward, uid } from "./game";
import type { Attribute, Daily, GameState, Skill, Task, Todo } from "./types";

export const DEFAULT_ATTRIBUTES: Attribute[] = [
  { id: "str", name: "Strength", short: "STR", color: "#e0685f", icon: "💪" },
  { id: "int", name: "Intellect", short: "INT", color: "#5fa8e0", icon: "🧠" },
  { id: "vit", name: "Vitality", short: "VIT", color: "#6fd39a", icon: "🌿" },
  { id: "spi", name: "Spirit", short: "SPI", color: "#b48ae6", icon: "✨" },
  { id: "cha", name: "Charisma", short: "CHA", color: "#e9b44c", icon: "🎭" },
];

export const DEFAULT_SKILLS: Skill[] = [
  { id: "athletics", name: "Athletics", icon: "🏃", color: "#e0685f" },
  { id: "lore", name: "Lore", icon: "📜", color: "#5fa8e0" },
  { id: "meditation", name: "Meditation", icon: "🧘", color: "#b48ae6" },
  { id: "tactics", name: "Tactics", icon: "♟️", color: "#e9b44c" },
  { id: "performance", name: "Performance", icon: "🎻", color: "#e58fc0" },
  { id: "persuasion", name: "Persuasion", icon: "🗣️", color: "#f0a05a" },
  { id: "survival", name: "Survival", icon: "🏕️", color: "#6fd39a" },
];

/** No-limit daily (old "habit"); bad ones are negative. */
function habit(title: string, attr: string | null, skill: string | null, negative = false): Daily {
  const t = newTask("daily", title) as Daily;
  t.target = 0;
  t.negative = negative;
  t.reward = presetReward("easy", attr ? { [attr]: 1 } : {}, skill ? { [skill]: 1 } : {});
  return t;
}

function daily(title: string, attr: string, skill: string, d: keyof typeof DIFFICULTIES, category: string, notes = ""): Daily {
  const t = newTask("daily", title) as Daily;
  t.difficulty = d;
  t.notes = notes;
  t.category = category;
  t.hpPenalty = DIFFICULTIES[d].hp;
  t.reward = presetReward(d, { [attr]: 1 }, { [skill]: 1 });
  return t;
}

export function makeInitialState(): GameState {
  const tasks: Task[] = [
    { ...habit("Drink a glass of water", "vit", "survival"), category: "Health" },
    { ...habit("Practice an instrument (15 min)", "spi", "performance"), category: "Creative" },
    { ...habit("Doomscrolling", null, null, true), hpPenalty: 3, category: "Vices" },
    daily("Workout", "str", "athletics", "medium", "Health", "Any movement counts. Bonus for sweat."),
    daily("Read 20 pages", "int", "lore", "easy", "Learning"),
    daily("Meditate 10 minutes", "spi", "meditation", "easy", "Mind"),
  ];
  const todo = newTask("todo", "Plan the week") as Todo;
  todo.reward = presetReward("easy", { int: 1 }, { tactics: 1 });
  todo.category = "Work";
  todo.checklist = [
    { id: uid(), text: "Review last week", done: false },
    { id: uid(), text: "Pick 3 priorities", done: false },
  ];
  tasks.push(todo);

  return {
    version: 2,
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
      questPoints: 5,
      attrs: Object.fromEntries(DEFAULT_ATTRIBUTES.map((a) => [a.id, 0])),
      skillXp: Object.fromEntries(DEFAULT_SKILLS.map((a) => [a.id, 0])),
      statPoints: 0,
      rank: 0,
      title: "Awakened",
      appearance: { bodyType: "male", skin: "light", hairStyle: "hair_messy", hairColor: "dark_brown", eyeColor: "brown" },
      equipment: { ...STARTER_EQUIPMENT },
      inventory: { potion: 2 },
      boosts: [],
    },
    attributes: DEFAULT_ATTRIBUTES.map((a) => ({ ...a })),
    skills: DEFAULT_SKILLS.map((a) => ({ ...a })),
    tasks,
    shop: [
      { id: uid(), title: "Watch an episode", notes: "", cost: 20, icon: "📺", timesBought: 0 },
      { id: uid(), title: "Fancy coffee", notes: "", cost: 35, icon: "☕", timesBought: 0 },
      { id: uid(), title: "Order takeout", notes: "", cost: 80, icon: "🍜", timesBought: 0 },
      { id: uid(), title: "Lazy afternoon", notes: "Guilt-free.", cost: 150, icon: "🛋️", timesBought: 0 },
    ],
    newGame: true,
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
      battlesWon: 0,
      battlesLost: 0,
      questsCompleted: 0,
      itemsCrafted: 0,
      byDay: {},
    },
    achievements: {},
    questBoard: [],
    activeQuest: null,
    companions: [],
    fx: [],
    popups: [],
  };
}
