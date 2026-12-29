// Game-rule checks. Run with `npm test` (bundled by Vite, executed by Node).
import assert from "node:assert/strict";
import { startBattle, takeTurn } from "../src/battle";
import { rankProgress } from "../src/data/world";
import { MONSTERS, MONSTER_LIST } from "../src/data/monsters";
import { ITEMS, craftable } from "../src/data/items";
import { questContext } from "../src/ai/quest";
import { DEFAULT_AI, aiSettings, companionPrompt, drawCreation, gearLooks } from "../src/ai/jobs";
import { addDays, attrLevel, combatStats, companionOutfitKey, cron, gameToday, isDueOn, multipliers, reducer, skillLevel, xpToNext } from "../src/game";
import { makeInitialState } from "../src/seed";
import { OLD_STEP_PROMPT, normalize, serialize } from "../src/storage";
import { combine, firstDoc, readDoc, step, type Doc, type SyncAction } from "../src/sync/merge";
import type { ActiveQuest, Daily, GameState, QuestEffect, Todo } from "../src/types";
import { MAX_STEPS, QUEST_RANKS, checkChance, clampEffects, itemStatCap, monsterCap, statLevelOf } from "../src/quest/rules";

const quiet = (s: GameState) => ({ ...s, popups: [], fx: [] });
let s = makeInitialState();
const START_QP = s.character.questPoints;
s = reducer(s, { type: "cron", now: Date.now() });
const today = gameToday(s.settings);
const yesterday = addDays(today, -1);
assert.equal(s.lastCron, today);

// ---- Daily: rewards incl. skill XP, quest points, first achievement; undo refunds.
const workout = s.tasks.find((t) => t.title === "Workout")!;
s = reducer(s, { type: "toggleDaily", id: workout.id });
assert.equal(s.character.xp, 20);
assert.equal(s.character.attrs.str, 2);
assert.equal(s.character.skillXp.athletics, 20);
assert.equal(s.character.questPoints, START_QP + 1);
assert.ok(s.achievements.first_step, "first task achievement");
assert.equal(s.character.gold, 4 + 10);
s = reducer(s, { type: "toggleDaily", id: workout.id });
assert.equal(s.character.xp, 0);
assert.equal(s.character.attrs.str, 0);
assert.equal(s.character.skillXp.athletics, 0);
assert.equal(s.character.gold, 10, "task gold refunded, achievement gold kept");
assert.equal(s.character.questPoints, START_QP, "undo takes QP back");
s = reducer(s, { type: "toggleDaily", id: workout.id });
assert.equal(s.character.questPoints, START_QP + 1, "re-check grants again (no first-of-day rule)");

// ---- Quest points: per-task amount, habit taps, scroll with no cap.
{
  let q = quiet(s);
  const w = q.tasks.find((t) => t.title.startsWith("Drink"))!;
  const qp0 = q.character.questPoints;
  q = reducer(q, { type: "dailyStep", id: w.id, delta: 1 });
  assert.equal(q.character.questPoints, qp0 + w.reward.qp, "habit tap grants qp");
  q = reducer(q, { type: "dailyStep", id: w.id, delta: -1 });
  assert.equal(q.character.questPoints, qp0, "habit undo removes qp");
  const tq = q.tasks.find((t) => t.kind === "todo")!;
  q = reducer(q, { type: "saveTask", task: { ...tq, reward: { ...tq.reward, qp: 3 } } });
  q = reducer(q, { type: "toggleTodo", id: tq.id });
  assert.equal(q.character.questPoints, qp0 + 3, "custom qp reward");
  q.character.questPoints = 50;
  q.character.inventory.tonic = 1;
  q = reducer(q, { type: "useItem", itemId: "tonic" });
  assert.equal(q.character.questPoints, 53, "quest scroll, no cap");
}

// ---- Habits: level up grants stat points.
const water = s.tasks.find((t) => t.title.startsWith("Drink"))!;
for (let i = 0; i < 10; i++) s = reducer(s, { type: "dailyStep", id: water.id, delta: 1 });
assert.equal(s.character.level, 2);
assert.equal(s.character.xp, 120 - xpToNext(1));
assert.equal(s.character.statPoints, 3);
assert.ok(s.popups.some((p) => p.kind === "levelUp"));
const doom = s.tasks.find((t) => t.title === "Doomscrolling")!;
assert.equal((s.tasks.find((t) => t.id === water.id) as Daily).counts[today], 10);
s = reducer(s, { type: "dailyStep", id: doom.id, delta: 1 });
assert.equal(s.character.hp, 47);
assert.equal(s.stats.habitDowns, 1);
s = reducer(s, { type: "dailyStep", id: doom.id, delta: -1 });
assert.equal(s.character.hp, 50, "undo restores HP");
const before = s;
s = reducer(s, { type: "dailyStep", id: doom.id, delta: -1 });
assert.equal(s.character.hp, before.character.hp, "undo at 0 is a no-op");
assert.equal(s.character.xp, before.character.xp);
s = reducer(s, { type: "saveTask", task: { ...(s.tasks.find((t) => t.id === doom.id) as Daily), target: 1 } });
s = reducer(s, { type: "dailyStep", id: doom.id, delta: 1 });
s = reducer(s, { type: "dailyStep", id: doom.id, delta: 1 });
assert.equal(s.character.hp, 47, "capped negative stops at target");
s = reducer(s, { type: "dailyStep", id: doom.id, delta: -1 });
s = reducer(s, { type: "saveTask", task: { ...(s.tasks.find((t) => t.id === doom.id) as Daily), target: 0 } });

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

// ---- Next day: missed dailies -> damage.
const st = structuredClone(quiet(s));
st.lastCron = yesterday;
for (const t of st.tasks) {
  t.createdAt -= 3 * 86_400_000;
  if (t.kind !== "daily") continue;
  t.history = t.title === "Workout" ? [yesterday] : [];
  t.completedOn = t.title === "Workout" ? yesterday : null;
}
const hpBefore = st.character.hp;
cron(st);
assert.equal(st.character.hp, hpBefore - 4, "2+2 for missed dailies");
assert.equal((st.tasks.find((t) => t.title === "Workout") as Daily).streak, 1);

const plan = st.tasks.find((t) => t.kind === "todo") as Todo;

// Rest mode: no damage, no penalty.
const rest = structuredClone(quiet(s));
rest.lastCron = yesterday;
rest.settings.restMode = true;
for (const t of rest.tasks) t.createdAt -= 3 * 86_400_000;
cron(rest);
assert.equal(rest.character.hp, s.character.hp);

// ---- Habit click/undo nets zero quest points.
let f = quiet(s);
const w0 = f.tasks.find((t) => t.id === water.id) as Daily;
f = reducer(f, { type: "saveTask", task: { ...w0, counts: {}, progressOn: null, progress: 0, lootOn: null } });
f = reducer(f, { type: "dailyStep", id: water.id, delta: 1 });
const e1 = f.character.questPoints;
for (let i = 0; i < 3; i++) {
  f = reducer(f, { type: "dailyStep", id: water.id, delta: -1 });
  f = reducer(f, { type: "dailyStep", id: water.id, delta: 1 });
}
assert.equal(f.character.questPoints, e1, "click/undo nets zero qp");

// ---- Ranks and achievements count completed quests (bosses are gone).
{
  const rq = structuredClone(quiet(s));
  rq.character.rank = 2;
  const items = rankProgress(rq).items;
  const qi = items.find((i) => i.key === "quests")!;
  assert.equal(qi.label, "Quests completed");
  assert.equal(qi.need, 1);
  assert.equal("boss" in rq, false, "no boss state");
  rq.stats.questsCompleted = 1;
  const after = reducer(rq, { type: "cron", now: Date.now() + 86_400_000 });
  assert.ok(after.achievements.quest1, "first quest achievement");
  const oldSave = { ...JSON.parse(serialize(rq)), boss: { bossId: "hydra", hp: 3 }, stats: { ...rq.stats, questsCompleted: undefined, bossesDefeated: 2 } };
  assert.equal(normalize(oldSave).stats.questsCompleted, 2, "bosses defeated migrate to quests completed");
}

// ---- Items: craft, equip, use.
let it = quiet(s);
it.character.inventory.dust = 3;
it = reducer(it, { type: "craft", itemId: "potion" });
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

// ---- Monster catalogue: create, edit, reset, delete; survives save/load.
{
  let mm = quiet(s);
  const mine = { id: "m_test", name: "Inbox Golem", emoji: "📬", level: 2, hp: 40, atk: 6, def: 2, xp: 14, gold: 7, drops: [] as [string, number][], desc: "made of unread mail" };
  mm = reducer(mm, { type: "saveMonster", monster: mine });
  assert.ok(MONSTER_LIST.some((m) => m.id === "m_test" && m.custom), "custom monster listed");
  mm = reducer(mm, { type: "saveMonster", monster: { ...MONSTERS.grub, hp: 99 } });
  assert.equal(MONSTERS.grub.hp, 99, "built-in edited");
  mm = reducer(mm, { type: "resetMonster", id: "grub" });
  assert.equal(MONSTERS.grub.hp, 30, "built-in reset");
  mm = reducer(mm, { type: "deleteMonster", id: "rat" });
  assert.ok(!MONSTER_LIST.some((m) => m.id === "rat"), "built-in deleted");
  const mb = normalize(JSON.parse(serialize(mm)));
  assert.ok(!MONSTER_LIST.some((m) => m.id === "rat") && MONSTER_LIST.some((m) => m.id === "m_test"), "catalogue survives save/load");
  assert.deepEqual(mb.deletedMonsters, ["rat"]);
  normalize(JSON.parse(serialize(quiet(s)))); // restore the default catalogue for later checks
  assert.ok(MONSTER_LIST.some((m) => m.id === "rat"));
}

// ---- Quest rules: rank table, check odds, effect clamping.
{
  assert.deepEqual(QUEST_RANKS.map((r) => r.cost), [2, 4, 7, 11, 16, 22, 30]);
  assert.deepEqual(QUEST_RANKS.map((r) => r.baseXp), [20, 40, 80, 160, 320, 640, 1280]);
  assert.equal(checkChance(3, 3), 50);
  assert.equal(checkChance(0, 10), 5);
  assert.equal(checkChance(20, 1), 95);
  const qs = structuredClone(quiet(s));
  qs.character.attrs.str = 10; // level 1
  assert.deepEqual(statLevelOf(qs, "str"), { name: "Strength", level: 1 });
  assert.equal(statLevelOf(qs, "nope"), null);

  const q: ActiveQuest = { notice: { id: "n", title: "t", rank: 0, summary: "", hook: "" }, steps: [], bonusGold: 25, bonusXp: 0, status: "running" };
  const out = clampEffects(qs, q, [
    { type: "gold", amount: 500 },
    { type: "giveItem", itemId: "nope", qty: 1 },
    { type: "giveItem", itemId: "herosword", qty: 1 },
    { type: "createItem", give: true, item: { name: "X", emoji: "🗡️", kind: "equip", slot: "weapon", rarity: "epic", desc: "", stats: { atk: 999 }, iconPrompt: "" } },
  ]);
  assert.deepEqual(out[0], { type: "gold", amount: 5 }, "clampEffects drops unknown ids and clamps");
  assert.equal(out.length, 2);
  const made = out[1] as Extract<QuestEffect, { type: "createItem" }>;
  assert.equal(made.item.rarity, "common");
  assert.ok((made.item.stats?.atk ?? 0) <= itemStatCap("common").atk);

  // fight with deleted / out-of-range monster dropped; new monster clamped
  const gone = reducer(quiet(s), { type: "deleteMonster", id: "bat" });
  assert.equal(clampEffects(gone, q, [{ type: "fight", monsterId: "bat" }]).length, 0, "fight with deleted monster dropped");
  normalize(JSON.parse(serialize(quiet(s))));
  assert.equal(clampEffects(qs, q, [{ type: "fight", monsterId: "drake" }]).length, 0, "out-of-range monster dropped");
  assert.deepEqual(clampEffects(qs, q, [{ type: "fight", monsterId: "grub" }]), [{ type: "fight", monsterId: "grub" }]);
  const nm = clampEffects(qs, q, [{ type: "fight", newMonster: { name: "Big", emoji: "🦖", level: 50, hp: 9999, atk: 999, def: 999, xp: 9999, gold: 9999, desc: "", iconPrompt: "", drops: [["nope", 1], ["dust", 2]] } }]);
  const big = (nm[0] as Extract<QuestEffect, { type: "fight" }>).newMonster!;
  assert.equal(big.level, 4);
  assert.ok(big.hp <= monsterCap(0).hp && big.atk <= monsterCap(0).atk);
  assert.deepEqual(big.drops, [["dust", 1]]);

  // hp never below 1; losses of gold/xp dropped
  qs.character.hp = 10;
  assert.deepEqual(clampEffects(qs, q, [{ type: "hp", amount: -50 }, { type: "gold", amount: -20 }]), [{ type: "hp", amount: -9 }]);
  // recipe with an unknown ingredient is removed (item still created)
  const rc = clampEffects(qs, q, [{ type: "createItem", give: false, recipe: { gold: 5, mats: { nope: 1 } }, item: { name: "Y", emoji: "🧪", kind: "consumable", rarity: "common", desc: "", iconPrompt: "" } }]);
  assert.equal(rc.length, 1);
  assert.equal((rc[0] as Extract<QuestEffect, { type: "createItem" }>).recipe, undefined);
}

// ---- Quest board and quest steps in the reducer.
{
  const base = structuredClone(quiet(s));
  base.activeQuest = null;
  base.questBoard = [];
  base.achievements.quest1 = 1; // its gold would muddy the reward checks
  let g = reducer(base, { type: "postNotices", notices: [{ title: "Rats in the cellar", rank: 0, summary: "s", hook: "h" }, { title: "Too hard", rank: 6, summary: "s", hook: "h" }] });
  assert.equal(g.questBoard.length, 2);
  assert.equal(g.questBoard[1].rank, 1, "notice rank clamped to player rank + 1");
  const [n1] = g.questBoard;

  // takeQuest guards
  g.character.questPoints = 1;
  assert.equal(reducer(g, { type: "takeQuest", id: n1.id }).activeQuest, null, "not enough QP");
  g.character.questPoints = 5;
  const tooHigh = structuredClone(g);
  tooHigh.questBoard[0].rank = 2;
  assert.equal(reducer(tooHigh, { type: "takeQuest", id: n1.id }).activeQuest, null, "rank above player + 1");
  g = reducer(g, { type: "takeQuest", id: n1.id });
  assert.equal(g.character.questPoints, 3);
  assert.equal(g.activeQuest?.status, "running");
  assert.equal(g.questBoard.length, 1, "taken notice leaves the board");
  const second = reducer(g, { type: "takeQuest", id: g.questBoard[0].id });
  assert.equal(second.character.questPoints, 3, "quest already running");

  // a step with gold + a found recipe + a checked choice
  const gold0 = g.character.gold;
  g = reducer(g, {
    type: "questStep",
    narration: "You find a chest.",
    effects: [
      { type: "gold", amount: 10 },
      { type: "createItem", give: false, recipe: { gold: 5, mats: { dust: 1 } }, item: { name: "Cellar Lamp", emoji: "🏮", kind: "consumable", rarity: "common", desc: "glows", iconPrompt: "a small paper lamp" } },
    ],
    choices: [{ text: "Lift it", check: { stat: "str", difficulty: 0 } }, { text: "Leave" }],
  });
  assert.equal(g.character.gold, gold0 + 10);
  assert.equal(g.activeQuest!.bonusGold, 10);
  const made = g.activeQuest!.steps[0].made![0];
  assert.equal(made.kind, "item");
  assert.ok(ITEMS[made.id]?.fromQuest && ITEMS[made.id].recipe, "found recipe item exists");
  assert.equal(g.character.inventory[made.id], undefined, "recipe only, no copy");
  assert.ok(craftable().some((i) => i.id === made.id));

  const strPts = g.character.attrs.str;
  g.character.attrs.str = 0;
  const pass = reducer(g, { type: "questPick", index: 0, roll: 50 });
  assert.deepEqual(pass.activeQuest!.steps[0].roll, { stat: "str", chance: 50, roll: 50, passed: true });
  const fail = reducer(g, { type: "questPick", index: 0, roll: 51 });
  assert.equal(fail.activeQuest!.steps[0].roll!.passed, false);
  g = pass;
  g.character.attrs.str = strPts;
  {
    // player-written action: appended and picked; unknown check stat dropped; blank ignored
    const pre = structuredClone(g);
    pre.activeQuest!.steps[0].picked = undefined;
    pre.activeQuest!.steps[0].roll = undefined;
    const own = reducer(pre, { type: "questPick", index: -1, roll: 1, custom: { text: " Sneak past ", check: { stat: "str", difficulty: 0 } } });
    const st = own.activeQuest!.steps[0];
    assert.equal(st.choices[st.picked!].text, "Sneak past");
    assert.equal(st.roll!.stat, "str");
    const bogus = reducer(pre, { type: "questPick", index: -1, roll: 1, custom: { text: "Fly", check: { stat: "nope", difficulty: 9 } } }).activeQuest!.steps[0];
    assert.equal(bogus.roll, undefined);
    assert.equal(reducer(pre, { type: "questPick", index: -1, roll: 1, custom: { text: "  " } }).activeQuest!.steps[0].picked, undefined);
  }

  // a fight, then the battle result is recorded on the step
  g = reducer(g, { type: "questStep", narration: "A rat!", effects: [{ type: "fight", monsterId: "rat" }], choices: [] });
  assert.deepEqual(g.activeQuest!.steps[1].fight, { monsterId: "rat" });
  const saved = normalize(JSON.parse(serialize(g)));
  assert.deepEqual(saved.activeQuest, g.activeQuest, "activeQuest with pendingFight survives save/load");
  const xp0 = g.character.xp + g.stats.totalXp;
  g = reducer(g, { type: "battleEnd", monsterId: "rat", won: true, potionsUsed: 0 });
  assert.equal(g.activeQuest!.steps[1].fight!.result, "won");
  assert.ok(g.character.xp + g.stats.totalXp > xp0, "monster XP granted");

  // a new monster gets saved as found on a quest
  g = reducer(g, { type: "questStep", narration: "Something else!", effects: [{ type: "fight", newMonster: { name: "Cellar Mimic", emoji: "📦", level: 3, hp: 40, atk: 6, def: 2, xp: 15, gold: 8, desc: "a box with teeth", iconPrompt: "a wooden box with teeth", drops: [] } }], choices: [] });
  const nmId = g.activeQuest!.steps[2].fight!.monsterId;
  assert.ok(MONSTERS[nmId]?.fromQuest, "new monster saved");
  g = reducer(g, { type: "battleEnd", monsterId: nmId, won: false, potionsUsed: 0 });
  assert.equal(g.activeQuest!.steps[2].fight!.result, "lost");

  // ending: won grants the base reward and counts the quest
  const done0 = g.stats.questsCompleted, gold1 = g.character.gold;
  g = reducer(g, { type: "questStep", narration: "The cellar is quiet.", effects: [], choices: [{ text: "ignored" }], end: "won" });
  assert.equal(g.activeQuest!.status, "won");
  assert.deepEqual(g.activeQuest!.steps.at(-1)!.choices, []);
  assert.equal(g.stats.questsCompleted, done0 + 1);
  assert.equal(g.character.gold, gold1 + Math.round(QUEST_RANKS[0].baseGold * combatStats(g).goldBonus * multipliers(g).gold));
  const after = reducer(g, { type: "questStep", narration: "more", effects: [{ type: "gold", amount: 5 }], choices: [] });
  assert.equal(after.character.gold, g.character.gold, "questStep ignored when not running");
  g = reducer(g, { type: "closeQuest" });
  assert.equal(g.activeQuest, null);

  // eight steps without an ending count as won
  let h = structuredClone(base);
  h.character.questPoints = 5;
  h = reducer(h, { type: "postNotices", notices: [{ title: "Long road", rank: 0, summary: "s", hook: "h" }] });
  h = reducer(h, { type: "takeQuest", id: h.questBoard[0].id });
  for (let i = 0; i < MAX_STEPS; i++) h = reducer(h, { type: "questStep", narration: `step ${i}`, effects: [], choices: [{ text: "go on" }] });
  assert.equal(h.activeQuest!.status, "won");
  assert.equal(h.stats.questsCompleted, base.stats.questsCompleted + 1);
  h = reducer(h, { type: "abandonQuest" });
  assert.equal(h.activeQuest, null);

  const old = normalize(JSON.parse(serialize(base)));
  assert.deepEqual([old.questBoard, old.activeQuest], [[], null]);
  normalize(JSON.parse(serialize(quiet(s)))); // reset catalogues
}

// ---- Review fixes: no stuck steps, per-quest item limit, no redraws.
{
  let k = structuredClone(quiet(s));
  k.achievements.quest1 = 1;
  k.activeQuest = null;
  k.questBoard = [];
  k.character.questPoints = 5;
  k = reducer(k, { type: "postNotices", notices: [{ title: "Lost cat", rank: 0, summary: "s", hook: "h" }] });
  k = reducer(k, { type: "takeQuest", id: k.questBoard[0].id });
  k = reducer(k, { type: "questStep", narration: "A beast!", effects: [{ type: "fight", monsterId: "made-up" }], choices: [] });
  assert.deepEqual(k.activeQuest!.steps[0].choices, [{ text: "Continue" }], "a step with nothing to do gets a Continue choice");
  assert.equal(k.activeQuest!.steps[0].fight, undefined);

  const many: QuestEffect[] = Array.from({ length: 5 }, () => ({ type: "giveItem" as const, itemId: "dust", qty: 1 }));
  k = reducer(k, { type: "questPick", index: 0, roll: 1 });
  const before = k.character.inventory.dust ?? 0;
  k = reducer(k, { type: "questStep", narration: "Loot!", effects: many, choices: [{ text: "go" }] });
  assert.equal((k.character.inventory.dust ?? 0) - before, QUEST_RANKS[0].maxItems, "item rewards capped per quest");
  assert.equal(k.activeQuest!.items, QUEST_RANKS[0].maxItems);

  // a creation that already has a picture is never redrawn (returns before touching ComfyUI)
  const drawnItem = { ...ITEMS.dust, id: "q_drawn", img: "icon-x.png", iconPrompt: "dust", custom: true };
  const pic = reducer(quiet(s), { type: "saveItem", item: drawnItem });
  let dispatched = 0;
  await drawCreation(pic, () => dispatched++, "item", "q_drawn");
  assert.equal(dispatched, 0, "already drawn: nothing to do");
  normalize(JSON.parse(serialize(quiet(s))));
}

// ---- What Claude is told about the hero and the quest so far.
{
  const qc = structuredClone(quiet(s));
  qc.activeQuest = {
    notice: { id: "n", title: "Rats in the cellar", rank: 0, summary: "Clear the cellar.", hook: "The innkeeper waves you over." },
    steps: [{ narration: "You go down the stairs.", effects: [{ type: "gold", amount: 5 }], choices: [{ text: "Sneak", check: { stat: "agi", difficulty: 2 } }, { text: "Charge" }], picked: 0, roll: { stat: "agi", chance: 40, roll: 81, passed: false } }],
    bonusGold: 5, bonusXp: 0, status: "running",
  };
  const ctx = questContext(qc);
  assert.ok(ctx.includes("rolled 81: FAILED"), "roll result is shown");
  assert.ok(ctx.includes("Rats in the cellar"));
  assert.ok(ctx.includes("grub"), "in-range monster listed");
  assert.ok(!ctx.includes("drake"), "out-of-range monster hidden");
  assert.ok(!ctx.includes("herosword"), "items above the rarity cap hidden");
  assert.ok(ctx.includes("25 gold"), "remaining bonus budget");
}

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
assert.equal(m.tasks[0].reward.qp, 1, "old tasks get 1 qp");
assert.equal(normalize({ ...v1, character: { ...v1.character, energy: 7 } }).character.questPoints, 7, "energy migrates to qp");
assert.equal("energy" in m.character, false);
assert.deepEqual(m.tasks[0].reward.skills, {});
assert.equal((m.tasks[0] as Daily).target, 1);
const m2 = reducer(m, { type: "cron", now: Date.now() });
assert.equal(m2.lastCron, today);
assert.throws(() => normalize({ foo: 1 }));
const old = { ...v1, tasks: [{ kind: "habit", id: "h", title: "both", reward: { xp: 5, gold: 1, attrs: {} }, up: true, down: true, hpPenalty: 4, log: { [today]: { up: 2, down: 1 } } }] };
const mh = normalize(old).tasks as Daily[];
assert.equal(mh.length, 2, "two-way habit splits in two");
assert.equal(mh[0].kind, "daily");
assert.equal(mh[0].target, 0);
assert.equal(mh[0].counts[today], 2);
assert.ok(mh[1].negative && mh[1].target === 0 && mh[1].hpPenalty === 4);
assert.equal(mh[1].counts[today], 1);
assert.notEqual(mh[0].id, mh[1].id);

// ---- Per-click dailies are never "missed" and prune old counts.
const pc = normalize(JSON.parse(serialize(st)));
const pw = pc.tasks.find((t) => t.title.startsWith("Drink")) as Daily;
pw.counts[addDays(today, -100)] = 1;
pc.lastCron = yesterday;
for (const t of pc.tasks) if (t.kind === "daily" && t.target !== 0 && !t.negative) t.history.push(yesterday);
const hp0 = pc.character.hp;
cron(pc);
assert.equal(pc.character.hp, hp0, "per-click dailies never cost HP when skipped");
assert.equal(pw.counts[addDays(today, -100)], undefined, "old counts pruned");

// ---- Hero tags are a cache of description/gender/age: changing those clears them, saving tags keeps them.
let h = reducer(makeInitialState(), { type: "setAi", patch: { description: "a cute boy", tags: "1boy, white hair" } });
h = reducer(h, { type: "setAi", patch: { seed: 5 } });
assert.equal(h.character.ai?.tags, "1boy, white hair", "unrelated change keeps tags");
h = reducer(h, { type: "setAi", patch: { description: "a cute boy" } });
assert.equal(h.character.ai?.tags, "1boy, white hair", "same description keeps tags");
h = reducer(h, { type: "setAi", patch: { age: 22 } });
assert.equal(h.character.ai?.tags, "", "new age clears tags");

// ---- Character creation: fresh games ask for it, older saves don't, finishing clears it.
{
  const fresh = makeInitialState();
  assert.equal(fresh.newGame, true, "fresh game shows creation");
  assert.equal(normalize(JSON.parse(serialize(fresh))).newGame, true, "reload mid-creation keeps it");
  const { newGame: _n, ...old } = JSON.parse(serialize(fresh));
  assert.equal(normalize(old).newGame, false, "old saves skip creation");
  assert.equal(reducer(fresh, { type: "finishCreation" }).newGame, false);
}

console.log("✓ all game-logic checks passed");

// ---- Old default skills are renamed in place (XP kept), new ones added once, custom names left alone.
{
  const old = JSON.parse(serialize(quiet(makeInitialState())));
  old.skills = [
    { id: "fitness", name: "Fitness", icon: "🏋️", color: "#e0685f" },
    { id: "creativity", name: "Art", icon: "🎨", color: "#e58fc0" },
  ];
  old.character.skillXp = { fitness: 30, creativity: 5 };
  const m = normalize(old);
  assert.deepEqual(m.skills.map((k) => k.name), ["Athletics", "Art", "Persuasion", "Survival"]);
  assert.equal(m.skills[0].id, "fitness");
  assert.equal(m.character.skillXp.fitness, 30);
  m.skills = m.skills.filter((k) => k.name !== "Survival");
  assert.ok(!normalize(JSON.parse(serialize(m))).skills.some((k) => k.name === "Survival"), "deleted new skill stays deleted");
}

// old default quest tone in a save gives way to the new default; edited tones stay
{
  const old = JSON.parse(serialize(quiet(makeInitialState())));
  old.settings.ai = { questTone: "a light-hearted isekai adventurers' guild: warm, a little funny, never grim or gory. No NSFW content." };
  assert.equal(aiSettings(normalize(old)).questTone, DEFAULT_AI.questTone);
  old.settings.ai = { questTone: "my own tone" };
  assert.equal(aiSettings(normalize(old)).questTone, "my own tone");
}

// ---- Companions: recruit effect, invitation, roster, gear.
{
  const base = structuredClone(quiet(s));
  base.questBoard = [];
  base.companions = [];
  base.activeQuest = { notice: { id: "n", title: "T", rank: 0, summary: "s", hook: "h" }, steps: [], bonusGold: 0, bonusXp: 0, status: "running" };
  const rec = (name: string): QuestEffect => ({ type: "recruit", recruit: { name, personality: "Quiet and loyal.", looks: "tall woman, red braid" } });

  // clamp: one per call, none once a step already invited, strings capped, empty name dropped
  assert.equal(clampEffects(base, base.activeQuest!, [rec("Mira"), rec("Tom")]).length, 1);
  assert.equal(clampEffects(base, base.activeQuest!, [rec("  ")]).length, 0, "empty name dropped");
  const long = clampEffects(base, base.activeQuest!, [rec("x".repeat(100))])[0] as Extract<QuestEffect, { type: "recruit" }>;
  assert.equal(long.recruit.name.length, 40);

  let g = reducer(base, { type: "questStep", narration: "A woman waves.", effects: [rec("Mira")], choices: [{ text: "Go on" }] });
  assert.equal(g.activeQuest!.steps[0].invite?.name, "Mira");
  assert.equal(g.companions.length, 0, "not joined until accepted");
  assert.equal(clampEffects(g, g.activeQuest!, [rec("Tom")]).length, 0, "one invitation per quest");

  // choices wait for the answer
  assert.equal(reducer(g, { type: "questPick", index: 0, roll: 1 }).activeQuest!.steps[0].picked, undefined);
  assert.equal(reducer(g, { type: "abandonQuest" }).companions.length, 0, "abandon with a pending invite adds nobody");

  const declined = reducer(g, { type: "answerInvite", accept: false });
  assert.equal(declined.activeQuest!.steps[0].invite!.answer, "declined");
  assert.equal(declined.companions.length, 0);

  g = reducer(g, { type: "answerInvite", accept: true });
  assert.equal(g.activeQuest!.steps[0].invite!.answer, "accepted");
  assert.equal(g.companions.length, 1);
  const mira = g.companions[0];
  assert.equal(mira.name, "Mira");
  assert.equal(mira.active, false);
  assert.equal(mira.image, null);
  assert.deepEqual(mira.gallery, {});
  assert.equal(reducer(g, { type: "answerInvite", accept: true }).companions.length, 1, "answer only once");
  assert.equal(reducer(g, { type: "questPick", index: 0, roll: 1 }).activeQuest!.steps[0].picked, 0, "choices open after answering");

  // at most 2 active
  g.companions.push({ ...mira, id: "c2", name: "B", history: [] }, { ...mira, id: "c3", name: "C", history: [] });
  for (const id of [mira.id, "c2", "c3"]) g = reducer(g, { type: "companionActive", id, active: true });
  assert.deepEqual(g.companions.map((c) => c.active), [true, true, false]);

  // gear moves to and from the hero's bag; cached outfit picture is reused
  const torso = Object.values(ITEMS).filter((i) => i.slot === "torso").slice(0, 2);
  g.character.inventory = { [torso[0].id]: 1, [torso[1].id]: 1 };
  g.companions[0].image = "old.png";
  g = reducer(g, { type: "companionEquip", id: mira.id, itemId: torso[0].id });
  assert.equal(g.companions[0].equipment.torso, torso[0].id);
  assert.equal(g.character.inventory[torso[0].id] ?? 0, 0);
  assert.equal(g.companions[0].image, "old.png", "no cached picture: old one stays");
  g.companions[0].gallery = { [companionOutfitKey({ ...g.companions[0], equipment: { torso: torso[1].id } })]: "t1.png" };
  g = reducer(g, { type: "companionEquip", id: mira.id, itemId: torso[1].id });
  assert.equal(g.character.inventory[torso[0].id], 1, "swapped item returns to the bag");
  assert.equal(g.companions[0].image, "t1.png", "cached picture for the outfit");
  assert.equal(reducer(g, { type: "companionEquip", id: mira.id, itemId: "nope" }).companions[0].equipment.torso, torso[1].id);
  const off = reducer(g, { type: "companionUnequip", id: mira.id, slot: "torso" });
  assert.equal(off.companions[0].equipment.torso, undefined);
  assert.equal(off.character.inventory[torso[1].id], 1);

  g = reducer(g, { type: "companionImage", id: mira.id, outfitKey: "k", image: "new.png", prompt: "p", tags: "t" });
  assert.equal(g.companions[0].image, "new.png");
  assert.equal(g.companions[0].gallery.k, "new.png");
  assert.equal(g.companions[0].tags, "t");

  // shared timeline and chat
  assert.deepEqual(g.companions[0].history!.map((h) => h.icon), ["🤝", "🎁", "🎁"], "joined, then two gifts");
  const left = reducer(g, { type: "abandonQuest" });
  assert.equal(left.companions[0].history!.length, 4, "active companion remembers the abandoned quest");
  assert.equal(left.companions[2].history?.length ?? 0, 0, "inactive one doesn't");
  g = reducer(g, { type: "companionChat", id: mira.id, chatId: "a", text: "hi", reply: "hello" });
  g = reducer(g, { type: "companionChat", id: mira.id, chatId: "b", text: "yo", reply: "hey" });
  g = reducer(g, { type: "companionChat", id: mira.id, chatId: "a", text: "again", reply: "sure" });
  assert.deepEqual(g.companions[0].chats!.map((c) => [c.id, c.msgs.map((m) => m.text)]), [["a", ["hi", "hello", "again", "sure"]], ["b", ["yo", "hey"]]]);
  assert.deepEqual(reducer(g, { type: "deleteCompanionChat", id: mira.id, chatId: "a" }).companions[0].chats!.map((c) => c.id), ["b"]);
  const oldSave = JSON.parse(serialize(g));
  oldSave.companions[0] = { ...oldSave.companions[0], chats: undefined, chat: [{ me: true, text: "old", ts: 5 }] };
  const migrated = normalize(oldSave).companions[0];
  assert.deepEqual(migrated.chats!.map((c) => [c.started, c.msgs.length]), [[5, 1]], "old single chat becomes the first chat");
  assert.ok(!("chat" in migrated));

  // save round-trip, old saves
  assert.deepEqual(normalize(JSON.parse(serialize(g))).companions, g.companions);
  const old = JSON.parse(serialize(g));
  delete old.companions;
  assert.deepEqual(normalize(old).companions, []);

  // release returns gear
  g = reducer(g, { type: "releaseCompanion", id: mira.id });
  assert.equal(g.companions.length, 2);
  assert.equal(g.character.inventory[torso[1].id], 1, "released companion's gear back in the bag");
  console.log("✓ companions");
}

// ---- Companions in the narrator's context; old default step prompt gives way to the new one.
{
  const qc = structuredClone(quiet(s));
  const torso = Object.values(ITEMS).find((i) => i.slot === "torso")!;
  const mk = (id: string, name: string, active: boolean) => ({
    id, name, active, personality: `${name} personality`, looks: "", equipment: active ? { torso: torso.id } : {},
    tags: "", base: { top: "", bottom: "", shoes: "" }, seed: 1, image: null, outfitKey: null, gallery: {},
  });
  qc.companions = [];
  qc.activeQuest = null;
  assert.match(questContext(qc), /COMPANIONS: none/);
  qc.companions = [mk("a", "Mira", true), mk("b", "Benny", false)];
  qc.activeQuest = { notice: { id: "n", title: "T", rank: 0, summary: "s", hook: "h" }, steps: [], bonusGold: 0, bonusXp: 0, status: "running" };
  let ctx = questContext(qc);
  assert.match(ctx, /COMPANIONS/);
  assert.ok(ctx.includes("Mira") && ctx.includes("Mira personality") && ctx.includes(torso.name), "active companion listed with gear");
  assert.ok(!ctx.includes("Benny"), "inactive companion left out");
  assert.match(ctx, /may invite one new companion/);
  qc.activeQuest.steps.push({ narration: "x", effects: [], choices: [], invite: { name: "Tom", personality: "p", looks: "l", answer: "declined" } });
  ctx = questContext(qc);
  assert.match(ctx, /Tom offered to join: the hero DECLINED/);
  assert.match(ctx, /invitation was already offered/);

  const old = JSON.parse(serialize(quiet(makeInitialState())));
  old.settings.ai = { questStepPrompt: OLD_STEP_PROMPT };
  assert.equal(aiSettings(normalize(old)).questStepPrompt, DEFAULT_AI.questStepPrompt);
  assert.match(DEFAULT_AI.questStepPrompt, /never an animal/);
  console.log("✓ companions in quest context");
}

// ---- Companion picture prompt (no Claude: plain merge of looks + gear).
{
  const ps = structuredClone(quiet(s));
  ps.settings.ai = { ...DEFAULT_AI, claudeVia: "api", claudeKey: "" };
  const torso = Object.values(ITEMS).find((i) => i.slot === "torso")!;
  const comp = {
    id: "c", name: "Mira", active: true, personality: "p", looks: "tall woman, red braid", equipment: { torso: torso.id },
    tags: "", base: { top: "", bottom: "", shoes: "" }, seed: 1, image: null, outfitKey: null, gallery: {},
  };
  const r = await companionPrompt(ps, comp, "someModel.safetensors");
  assert.ok(r.positive.includes("red braid"), "looks in prompt");
  assert.ok(r.positive.includes(gearLooks(ps, comp.equipment).torso!), "gear look in prompt");
  assert.ok(r.tags.length > 0);
  assert.ok(r.base.top.length > 0, "a base outfit is filled in");
  console.log("✓ companion picture prompt");
}

// ---- Review fixes: invite with a fight is dropped; invite on the final step can still be answered; deleting an item strips companions.
{
  const base = structuredClone(quiet(s));
  base.companions = [];
  base.activeQuest = { notice: { id: "n", title: "T", rank: 0, summary: "s", hook: "h" }, steps: [], bonusGold: 0, bonusXp: 0, status: "running" };
  const rec: QuestEffect = { type: "recruit", recruit: { name: "Mira", personality: "p", looks: "l" } };
  const fx2 = clampEffects(base, base.activeQuest!, [rec, { type: "fight", monsterId: "rat" }]);
  assert.ok(!fx2.some((e) => e.type === "recruit"), "no invite in a fight step");

  let g = reducer(base, { type: "questStep", narration: "She asks to come along.", effects: [rec], choices: [], end: "won" });
  assert.equal(g.activeQuest!.status, "won");
  g = reducer(g, { type: "answerInvite", accept: true });
  assert.equal(g.companions.length, 1, "final-step invite can be accepted");

  const torso = Object.values(ITEMS).find((i) => i.slot === "torso")!;
  g.companions[0].equipment = { torso: torso.id };
  g = reducer(g, { type: "deleteItem", id: torso.id });
  assert.equal(g.companions[0].equipment.torso, undefined, "deleted item leaves companion gear");
  console.log("✓ companion review fixes");
}

// ---- Sync: two computers play apart, then come together.
{
  const HOUR = 3_600_000;
  // Noon, so hours before and after it stay on the same day.
  const noon = new Date().setHours(12, 0, 0, 0);
  let n = 0;
  /** A computer: its save, what it does at a given time, and syncing with the shared service. */
  const service: { doc: string | null; version: number } = { doc: null, version: 0 };
  class Computer {
    s: GameState;
    constructor(s: GameState) {
      this.s = s;
    }
    do(ts: number, ...actions: SyncAction[]) {
      for (const action of actions) {
        const entry = { id: `${(n++).toString(16).padStart(8, "0")}-test`, ts, action };
        const next = step(this.s, entry);
        assert.deepEqual(step(this.s, entry), next, "the same entry gives the same result");
        this.s = next;
      }
    }
    sync(ts = noon) {
      const mine = this.s;
      const sent = mine.sync!.pending.map((e) => e.id);
      if (!service.doc) service.doc = JSON.stringify(firstDoc(mine, ts));
      else {
        const { state, doc } = combine(mine, readDoc(service.doc), String(service.version), ts);
        if (doc) service.doc = JSON.stringify(doc);
        if (doc) service.version++;
        this.do(ts, { type: "synced", sync: { id: "g", version: String(service.version) }, sent, base: state });
        return;
      }
      this.do(ts, { type: "synced", sync: { id: "g", version: String(service.version) }, sent });
    }
    task = (title: string) => this.s.tasks.find((t) => t.title === title)!;
  }
  const same = (a: Computer, b: Computer) => {
    const plain = (c: Computer) => JSON.parse(serialize({ ...c.s, sync: undefined, settings: { ...c.s.settings, ai: undefined } }));
    assert.deepEqual(plain(a), plain(b), "both computers end up with the same save");
  };
  const pair = (change: (s: GameState) => void = () => {}) => {
    service.doc = null;
    service.version = 0;
    const s0 = makeInitialState();
    s0.newGame = false;
    s0.lastCron = gameToday(s0.settings, noon);
    s0.settings.ai = { ...DEFAULT_AI, claudeKey: "secret", comfyUrl: "http://a" };
    change(s0);
    const a = new Computer(s0);
    a.do(noon, { type: "synced", sync: { id: "g", version: "" }, sent: [] });
    a.sync();
    const b = new Computer({ ...normalize(structuredClone(readDoc(service.doc!).state)), sync: { id: "g", version: "0", pending: [] } });
    return [a, b];
  };

  {
    const [a, b] = pair();
    assert.ok(!service.doc!.includes("secret") && !service.doc!.includes("http://a"), "this computer's settings aren't sent");
    const daily = a.task("Workout").id;
    const water = a.task(a.s.tasks.find((t) => t.title.startsWith("Drink"))!.title).id;
    const todo = a.s.tasks.find((t) => t.kind === "todo")!.id;
    a.do(noon + HOUR, { type: "toggleDaily", id: daily }, { type: "dailyStep", id: water, delta: 1 });
    b.do(noon + 2 * HOUR, { type: "toggleDaily", id: daily }, { type: "dailyStep", id: water, delta: 1 }, { type: "toggleTodo", id: todo });
    b.sync();
    a.sync();
    b.sync();
    same(a, b);
    const w = a.s.tasks.find((t) => t.id === daily) as Daily;
    assert.equal(w.completedOn, gameToday(a.s.settings, noon), "done on both stays done");
    assert.equal(w.history.length, 1);
    assert.equal(a.s.stats.tasksCompleted, 2, "and counts once");
    assert.equal((a.s.tasks.find((t) => t.id === water) as Daily).counts[gameToday(a.s.settings, noon)], 2, "clicks on both count");
    assert.ok((a.s.tasks.find((t) => t.id === todo) as Todo).done);
    assert.equal(a.s.settings.ai!.claudeKey, "secret", "this computer's settings are kept");
    assert.equal(a.s.sync!.pending.length, 0);
    const before = a.s;
    a.sync();
    assert.deepEqual(a.s, before, "nothing new, nothing changes");
  }

  {
    // The other computer already started the next day, without knowing of yesterday's daily.
    const [a, b] = pair((s) => (s.tasks = s.tasks.filter((t) => t.title === "Workout")));
    const id = a.task("Workout").id;
    a.do(noon + HOUR, { type: "toggleDaily", id });
    b.do(noon + 24 * HOUR, { type: "cron", now: noon + 24 * HOUR });
    assert.ok(b.s.character.hp < b.s.character.maxHp, "missed, as far as it knows");
    b.sync(noon + 24 * HOUR);
    a.sync(noon + 25 * HOUR);
    b.sync(noon + 25 * HOUR);
    same(a, b);
    assert.equal(b.s.character.hp, b.s.character.maxHp, "not missed after all");
    assert.equal((b.s.tasks[0] as Daily).streak, 1);
  }

  {
    // Editing a task on one computer keeps what the other did with it, and settings merge by field.
    const [a, b] = pair();
    const t = a.task("Workout");
    a.do(noon + HOUR, { type: "toggleDaily", id: t.id });
    b.do(noon + 2 * HOUR, { type: "saveTask", task: { ...t, title: "Gym" } }, { type: "updateSettings", patch: { ai: { ...aiSettings(b.s), style: "ink" } } });
    a.do(noon + 3 * HOUR, { type: "updateSettings", patch: { ai: { ...aiSettings(a.s), questTone: "grim" } } });
    a.sync();
    b.sync();
    a.sync();
    same(a, b);
    const g = a.task("Gym") as Daily;
    assert.ok(g.completedOn && g.awarded, "still done");
    assert.equal(a.s.settings.ai!.style, "ink");
    assert.equal(a.s.settings.ai!.questTone, "grim");
  }

  {
    // The same quest continued on both keeps the first story.
    const [a, b] = pair((s) => {
      s.activeQuest = { notice: { id: "n", title: "T", rank: 0, summary: "s", hook: "h" }, steps: [], bonusGold: 0, bonusXp: 0, status: "running" };
    });
    const choices = [{ text: "Go" }];
    a.do(noon + HOUR, { type: "questStep", narration: "A1", effects: [], choices }, { type: "questPick", index: 0, roll: 1 });
    b.do(noon + 2 * HOUR, { type: "questStep", narration: "B1", effects: [], choices }, { type: "questPick", index: 0, roll: 1 }, { type: "questStep", narration: "B2", effects: [], choices });
    b.sync();
    a.sync();
    b.sync();
    same(a, b);
    assert.deepEqual(b.s.activeQuest!.steps.map((x) => x.narration), ["A1"]);
  }

  {
    // Sent, but the app closed before noting it: it isn't counted twice.
    const [a, b] = pair();
    const water = a.s.tasks.find((t) => t.title.startsWith("Drink"))!.id;
    a.do(noon + HOUR, { type: "dailyStep", id: water, delta: 1 });
    const crashed = a.s;
    a.sync();
    a.s = crashed;
    a.sync();
    b.sync();
    same(a, b);
    assert.equal((a.s.tasks.find((t) => t.id === water) as Daily).counts[gameToday(a.s.settings, noon)], 1);
  }

  {
    // Old actions are folded into the start; one that arrives later still counts.
    const [a, b] = pair();
    const water = a.s.tasks.find((t) => t.title.startsWith("Drink"))!.id;
    const later = noon + 70 * 24 * HOUR;
    a.do(noon + HOUR, { type: "dailyStep", id: water, delta: 1 });
    b.do(noon + 2 * HOUR, { type: "dailyStep", id: water, delta: 1 });
    a.sync();
    a.do(later, { type: "dailyStep", id: water, delta: 1 });
    a.sync(later);
    assert.equal((JSON.parse(service.doc!) as Doc).actions.length, 1);
    b.sync(later);
    a.sync(later);
    same(a, b);
    assert.equal(a.s.stats.habitUps, 3);
  }

  assert.throws(() => readDoc('{"format":99}'), /newer Habit RPG/);
  console.log("✓ sync of several computers");
}
