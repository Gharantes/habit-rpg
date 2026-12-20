// Monsters: the built-in list plus the player's own (Monster Manager) and ones quests create.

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
  /** one line, shown to Claude when it picks a monster */
  desc?: string;
  /** AI-generated picture file */
  img?: string;
  /** how it looks, as written by Claude; pre-fills the picture prompt */
  iconPrompt?: string;
  /** made by the player or a quest (not built in) */
  custom?: boolean;
  /** created by Claude during a quest */
  fromQuest?: boolean;
}

const list: Monster[] = [
  { id: "grub", name: "Gloom Grub", emoji: "🐛", level: 1, hp: 30, atk: 5, def: 1, xp: 12, gold: 6, drops: [["dust", 0.6], ["cloth", 0.3]], desc: "a sluggish worm that makes you want to nap" },
  { id: "rat", name: "Pantry Rat", emoji: "🐀", level: 2, hp: 38, atk: 6, def: 2, xp: 15, gold: 8, drops: [["hide", 0.4], ["dust", 0.4]], desc: "steals snacks and your focus" },
  { id: "bat", name: "Snooze Bat", emoji: "🦇", level: 3, hp: 44, atk: 8, def: 2, xp: 19, gold: 9, drops: [["fang", 0.25], ["dust", 0.5]], desc: "lulls travellers to sleep at noon" },
  { id: "wolf", name: "Distraction Wolf", emoji: "🐺", level: 5, hp: 70, atk: 12, def: 4, xp: 32, gold: 15, drops: [["hide", 0.6], ["fang", 0.4]], desc: "hunts anyone who checks their phone" },
  { id: "boar", name: "Tusk Boar", emoji: "🐗", level: 6, hp: 85, atk: 13, def: 6, xp: 38, gold: 17, drops: [["hide", 0.7], ["ore", 0.2]], desc: "charges through plans head-first" },
  { id: "spider", name: "Web of Excuses", emoji: "🕷️", level: 8, hp: 80, atk: 16, def: 4, xp: 44, gold: 20, drops: [["cloth", 0.6], ["crystal", 0.12]], desc: "spins webs out of reasons not to start" },
  { id: "skeleton", name: "Bone Clerk", emoji: "💀", level: 10, hp: 120, atk: 20, def: 8, xp: 62, gold: 28, drops: [["ore", 0.5], ["dust", 0.6]], desc: "files forms no one will ever read" },
  { id: "shambler", name: "Burnout Shambler", emoji: "🧟", level: 12, hp: 150, atk: 22, def: 9, xp: 74, gold: 32, drops: [["cloth", 0.5], ["crystal", 0.2]], desc: "a worker who forgot to rest" },
  { id: "wisp", name: "Regret Wisp", emoji: "👻", level: 14, hp: 130, atk: 27, def: 6, xp: 82, gold: 36, drops: [["crystal", 0.35], ["goldbar", 0.08]], desc: "whispers about what you should have done" },
  { id: "ogre", name: "Grudge Ogre", emoji: "👹", level: 18, hp: 230, atk: 32, def: 14, xp: 120, gold: 55, drops: [["ore", 0.7], ["fang", 0.5]], desc: "holds every grudge it has ever had" },
  { id: "scorpion", name: "Magma Scorpion", emoji: "🦂", level: 20, hp: 210, atk: 38, def: 12, xp: 132, gold: 60, drops: [["crystal", 0.4], ["goldbar", 0.15]], desc: "stings with molten deadlines" },
  { id: "drake", name: "Ember Drake", emoji: "🐉", level: 23, hp: 300, atk: 42, def: 16, xp: 170, gold: 80, drops: [["scale", 0.35], ["goldbar", 0.25]], desc: "a young dragon of scorched ambition" },
  { id: "oni", name: "Void Oni", emoji: "👺", level: 28, hp: 380, atk: 52, def: 20, xp: 230, gold: 110, drops: [["scale", 0.4], ["crystal", 0.5]], desc: "a demon from the space between tasks" },
  { id: "kraken", name: "Abyss Kraken", emoji: "🦑", level: 32, hp: 460, atk: 58, def: 22, xp: 280, gold: 130, drops: [["scale", 0.5], ["goldbar", 0.35]], desc: "drags whole afternoons into the deep" },
  { id: "nightlord", name: "The Night Owl", emoji: "🧛", level: 36, hp: 520, atk: 66, def: 26, xp: 340, gold: 160, drops: [["scale", 0.6], ["goldbar", 0.5]], desc: "thrives on sleepless nights" },
];

const BASE: Record<string, Monster> = Object.fromEntries(list.map((m) => [m.id, m]));
export const isBuiltInMonster = (id: string) => id in BASE;
export const baseMonster = (id: string): Monster | undefined => BASE[id];

/** Every monster by id (built-ins as edited, plus custom ones), deleted ones excluded. */
export const MONSTERS: Record<string, Monster> = { ...BASE };
/** The built-in monsters as shipped (the reference for capping what quests create). */
export const BUILT_IN_MONSTERS: readonly Monster[] = list;
export const MONSTER_LIST: Monster[] = [...list];

/** Rebuilds the catalogue from the save, like applyCatalog does for items. */
export function applyMonsters(overrides: Monster[] | undefined, removed: string[] | undefined) {
  for (const k of Object.keys(MONSTERS)) delete MONSTERS[k];
  Object.assign(MONSTERS, BASE);
  for (const m of overrides ?? []) MONSTERS[m.id] = m;
  for (const id of removed ?? []) if (BASE[id]) delete MONSTERS[id];
  MONSTER_LIST.length = 0;
  MONSTER_LIST.push(...Object.values(MONSTERS));
}
