// Game-rule checks. Run with `npm test` (bundled by Vite, executed by Node).
import assert from "node:assert/strict";
import { addDays, attrLevel, cron, gameToday, reducer, xpToNext } from "../src/game";
import { makeInitialState } from "../src/seed";
import { normalize, serialize } from "../src/storage";
import type { Daily } from "../src/types";

let s = makeInitialState();
s = reducer(s, { type: "cron", now: Date.now() });
const today = gameToday(s.settings);
assert.equal(s.lastCron, today);

// Completing a daily grants its reward; unchecking refunds it exactly.
const workout = s.tasks.find((t) => t.title === "Workout")!;
s = reducer(s, { type: "toggleDaily", id: workout.id });
const w = s.tasks.find((t) => t.id === workout.id) as Daily;
assert.equal(w.completedOn, today);
assert.equal(w.streak, 1);
assert.equal(s.character.xp, 20);
assert.equal(s.character.gold, 4);
assert.equal(s.character.attrs.str, 2);
s = reducer(s, { type: "toggleDaily", id: workout.id });
assert.equal(s.character.xp, 0);
assert.equal(s.character.gold, 0);
assert.equal(s.character.attrs.str, 0);
s = reducer(s, { type: "toggleDaily", id: workout.id });

// Habit taps: rewards, level up, attribute level, HP loss.
const water = s.tasks.find((t) => t.title.startsWith("Drink"))!;
for (let i = 0; i < 10; i++) s = reducer(s, { type: "habit", id: water.id, dir: "up" });
assert.equal(s.character.level, 2);
assert.equal(s.character.xp, 120 - xpToNext(1));
assert.equal(attrLevel(s.character.attrs.vit).level, 1);
const doom = s.tasks.find((t) => t.title === "Doomscrolling")!;
s = reducer(s, { type: "habit", id: doom.id, dir: "down" });
assert.equal(s.character.hp, 47);

// Shop.
s = reducer(s, { type: "buy", id: s.shop[0].id });
assert.equal(s.character.gold, 24 - 20);
s = reducer(s, { type: "buy", id: s.shop[3].id }); // too expensive
assert.equal(s.character.gold, 4);

// Next day: Workout done yesterday, the other two dailies missed -> 2 + 2 HP.
const st = structuredClone(s);
const yesterday = addDays(today, -1);
st.lastCron = yesterday;
for (const t of st.tasks) {
  t.createdAt -= 3 * 86_400_000;
  if (t.kind !== "daily") continue;
  if (t.title === "Workout") {
    t.history = [yesterday];
    t.completedOn = yesterday;
  } else {
    t.history = [];
    t.completedOn = null;
  }
}
cron(st);
assert.equal(st.lastCron, today);
assert.equal(st.character.hp, 47 - 4);
assert.equal((st.tasks.find((t) => t.title === "Read 20 pages") as Daily).streak, 0);
assert.equal((st.tasks.find((t) => t.title === "Workout") as Daily).streak, 1);

// Rest mode: no damage.
const rest = structuredClone(s);
rest.lastCron = yesterday;
rest.settings.restMode = true;
for (const t of rest.tasks) t.createdAt -= 3 * 86_400_000;
cron(rest);
assert.equal(rest.character.hp, s.character.hp);

// Fainting.
const f = structuredClone(st);
f.character.hp = 2;
f.character.gold = 100;
const f2 = reducer(f, { type: "habit", id: doom.id, dir: "down" });
assert.equal(f2.stats.faints, 1);
assert.equal(f2.character.hp, f2.character.maxHp);
assert.equal(f2.character.gold, 90);
assert.equal(f2.character.xp, 0);

// Save round trip + rejection of junk.
const back = normalize(JSON.parse(serialize(st)));
assert.equal(back.tasks.length, st.tasks.length);
assert.deepEqual(back.character, st.character);
assert.throws(() => normalize({ foo: 1 }));

// Deleting an attribute strips it from rewards.
const d = reducer(st, { type: "deleteAttribute", id: "str" });
assert.ok(!("str" in d.character.attrs));
assert.ok(d.tasks.every((t) => !("str" in t.reward.attrs)));

console.log("✓ all game-logic checks passed");
