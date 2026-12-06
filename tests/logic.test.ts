// Game-rule checks. Run with `npm test` (bundled by Vite, executed by Node).
import assert from "node:assert/strict";
import { startBattle, takeTurn } from "../src/battle";
import { MONSTERS } from "../src/data/world";
import { addDays, attrLevel, cron, gameToday, isDueOn, questComplete, reducer, skillLevel, xpToNext } from "../src/game";
import { makeInitialState } from "../src/seed";
import { normalize, serialize } from "../src/storage";
import type { Daily, GameState, Todo } from "../src/types";

const quiet = (s: GameState) => ({ ...s, popups: [], fx: [] });
let s = makeInitialState();
s = reducer(s, { type: "cron", now: Date.now() });
const today = gameToday(s.settings);
const yesterday = addDays(today, -1);
assert.equal(s.lastCron, today);
assert.equal(s.market.items.length, 8, "market stocked");

// ---- Daily: rewards incl. skill XP, energy, first achievement; undo refunds.
const workout = s.tasks.find((t) => t.title === "Workout")!;
s = reducer(s, { type: "toggleDaily", id: workout.id });
assert.equal(s.character.xp, 20);
assert.equal(s.character.attrs.str, 2);
assert.equal(s.character.skillXp.fitness, 20);
assert.equal(s.character.energy, 6);
assert.ok(s.achievements.first_step, "first task achievement");
assert.equal(s.character.gold, 4 + 10);
s = reducer(s, { type: "toggleDaily", id: workout.id });
assert.equal(s.character.xp, 0);
assert.equal(s.character.attrs.str, 0);
assert.equal(s.character.skillXp.fitness, 0);
assert.equal(s.character.gold, 10, "task gold refunded, achievement gold kept");
s = reducer(s, { type: "toggleDaily", id: workout.id });
assert.equal(s.character.energy, 6, "re-checking doesn't farm energy");

// ---- Habits: level up grants stat points.
const water = s.tasks.find((t) => t.title.startsWith("Drink"))!;
for (let i = 0; i < 10; i++) s = reducer(s, { type: "habit", id: water.id, dir: "up" });
assert.equal(s.character.level, 2);
assert.equal(s.character.xp, 120 - xpToNext(1));
assert.equal(s.character.statPoints, 3);
assert.ok(s.popups.some((p) => p.kind === "levelUp"));
const doom = s.tasks.find((t) => t.title === "Doomscrolling")!;
s = reducer(s, { type: "habit", id: doom.id, dir: "down" });
assert.equal(s.character.hp, 47);

// ---- Stat points.
s = reducer(s, { type: "allocate", attrId: "str" });
assert.equal(s.character.statPoints, 2);
assert.equal(s.character.attrs.str, 7);

// ---- Multi-count daily.
const read = s.tasks.find((t) => t.title === "Read 20 pages") as Daily;
s = reducer(s, { type: "saveTask", task: { ...read, target: 3 } });
s = reducer(s, { type: "dailyStep", id: read.id, delta: 1 });
s = reducer(s, { type: "dailyStep", id: read.id, delta: 1 });
assert.equal((s.tasks.find((t) => t.id === read.id) as Daily).completedOn, null);
s = reducer(s, { type: "dailyStep", id: read.id, delta: 1 });
assert.equal((s.tasks.find((t) => t.id === read.id) as Daily).completedOn, today);
s = reducer(s, { type: "dailyStep", id: read.id, delta: -1 });
const r2 = s.tasks.find((t) => t.id === read.id) as Daily;
assert.equal(r2.completedOn, null);
assert.equal(r2.progress, 2);

// ---- Schedules.
const monthly = { ...read, schedule: { type: "monthly" as const, dates: [31] } };
assert.ok(isDueOn(monthly, "2027-02-28"), "31st falls on last day of Feb");
assert.ok(!isDueOn(monthly, "2027-02-27"));
const weekly = { ...read, schedule: { type: "weekly" as const, days: [1] } };
assert.ok(isDueOn(weekly, "2026-12-07")); // a Monday
assert.ok(!isDueOn(weekly, "2026-12-08"));

// ---- Next day: missed dailies + failed daily quest -> damage & penalty.
const st = structuredClone(quiet(s));
st.lastCron = yesterday;
st.dailyQuest.today = { date: yesterday, manual: {}, claimed: false };
for (const t of st.tasks) {
  t.createdAt -= 3 * 86_400_000;
  if (t.kind !== "daily") continue;
  t.history = t.title === "Workout" ? [yesterday] : [];
  t.completedOn = t.title === "Workout" ? yesterday : null;
}
const hpBefore = st.character.hp;
cron(st);
assert.equal(st.character.hp, hpBefore - 4 - 10, "2+2 for dailies, 10 for the quest");
assert.ok(st.penalty, "penalty applied");
assert.equal((st.tasks.find((t) => t.title === "Workout") as Daily).streak, 1);

// Penalty halves rewards until today's quest is cleared, which lifts it.
const plan = st.tasks.find((t) => t.kind === "todo") as Todo;
let p = reducer(st, { type: "toggleTodo", id: plan.id });
assert.equal((p.tasks.find((t) => t.id === plan.id) as Todo).awarded!.xp, 5, "10 XP halved");
p.stats.byDay[today] = { xp: 100, gold: 0, tasks: 5, ups: 0, downs: 0, dmg: 0 };
p = reducer(p, { type: "questStep", objectiveId: "dq_move", delta: 1 });
p.dailyQuest.today.manual.dq_move = 20;
assert.ok(questComplete(p));
p = reducer(p, { type: "claimQuest" });
assert.equal(p.penalty, null);
assert.ok(p.dailyQuest.today.claimed);

// Rest mode: no damage, no penalty.
const rest = structuredClone(quiet(s));
rest.lastCron = yesterday;
rest.dailyQuest.today = { date: yesterday, manual: {}, claimed: false };
rest.settings.restMode = true;
for (const t of rest.tasks) t.createdAt -= 3 * 86_400_000;
cron(rest);
assert.equal(rest.character.hp, s.character.hp);
assert.equal(rest.penalty, null);

// ---- Boss quests take damage from real tasks.
let b = reducer(quiet(s), { type: "startBoss", bossId: "hydra" });
assert.equal(b.boss!.hp, 250);
b = reducer(b, { type: "toggleTodo", id: plan.id });
assert.ok(b.boss!.hp < 250, "completing a task strikes the boss");
b.boss!.hp = 1;
b = reducer(b, { type: "habit", id: water.id, dir: "up" });
assert.equal(b.boss, null, "boss defeated");
assert.equal(b.stats.bossesDefeated, 1);
assert.ok(b.achievements.boss1);

// ---- Items: craft, equip, use.
let it = quiet(s);
it.character.inventory.dust = 3;
it = reducer(it, { type: "craft", recipeId: "r_potion" });
assert.equal(it.character.inventory.potion, 4);
assert.equal(it.character.inventory.dust, undefined);
it.character.inventory.spear = 1;
it = reducer(it, { type: "equip", itemId: "spear" });
assert.equal(it.character.equipment.weapon, "spear");
assert.equal(it.character.inventory.dagger, 1, "old weapon back in the bag");
it.character.hp = 10;
it = reducer(it, { type: "useItem", itemId: "potion" });
assert.equal(it.character.hp, 30);
assert.equal(it.character.inventory.potion, 3);

// ---- Battle engine (deterministic rng) + result.
let bs = startBattle({ hp: 80, maxHp: 80, mana: 12, maxMana: 12, atk: 12, mag: 8, def: 4, crit: 0 }, MONSTERS.grub, 1);
let rnd = 0.5;
for (let i = 0; i < 20 && !bs.over; i++) bs = takeTurn(bs, "attack", () => (rnd = (rnd + 0.37) % 1)).state;
assert.equal(bs.over, "won");
const xpBefore = it.character.xp + it.stats.totalXp;
it = reducer(it, { type: "battleEnd", monsterId: "grub", won: true, potionsUsed: 0 });
assert.equal(it.stats.battlesWon, 1);
assert.ok(it.character.xp + it.stats.totalXp > xpBefore);

// ---- Rank promotion requires meeting every requirement.
let rk = quiet(s);
rk = reducer(rk, { type: "promote" });
assert.equal(rk.character.rank, 0);
rk.character.level = 3;
rk.stats.tasksCompleted = 15;
(rk.tasks.find((t) => t.title === "Workout") as Daily).bestStreak = 3;
rk.achievements.extra = 1;
rk = reducer(rk, { type: "promote" });
assert.equal(rk.character.rank, 1);
assert.equal(rk.character.title, "Apprentice");

// ---- Level curves.
assert.equal(attrLevel(10).level, 1);
assert.equal(skillLevel(750).level, 5);

// ---- Save round trip, v1 migration, junk rejection.
const back = normalize(JSON.parse(serialize(st)));
assert.equal(back.tasks.length, st.tasks.length);
assert.deepEqual(back.character, st.character);
const v1 = { version: 1, character: { name: "Old", level: 4, xp: 3, hp: 20, maxHp: 50, gold: 9, attrs: { str: 5 } }, tasks: [{ kind: "daily", id: "a", title: "x", reward: { xp: 5, gold: 1, attrs: {} }, schedule: { type: "weekly", days: [1] }, history: [] }], lastCron: yesterday };
const m = normalize(v1);
assert.equal(m.character.level, 4);
assert.equal(m.character.rank, 0);
assert.deepEqual(m.tasks[0].reward.skills, {});
assert.equal((m.tasks[0] as Daily).target, 1);
const m2 = reducer(m, { type: "cron", now: Date.now() });
assert.equal(m2.lastCron, today);
assert.equal(m2.market.items.length, 8);
assert.throws(() => normalize({ foo: 1 }));

console.log("✓ all game-logic checks passed");
