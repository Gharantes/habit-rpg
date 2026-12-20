# AI Quests, Quest Points and Monster Manager — design

Date: 2026-12-19

## Intent

The Battle page today is a fixed list of 15 monsters in 5 zones plus multi-day boss quests, paid for with
Energy (cap 10, earned on the first completion of a task each day). The player wants fights to happen inside
stories: an AI writes quest notices on a board, the player spends Quest Points earned from real tasks to take
one, and plays it as a text adventure with stat checks, consequences, rewards and the occasional fight.
Monsters move into a player-editable Monster Manager, like the Item Manager. The point: fighting should feel
like a story the player's habits paid for, not a grind through the same list.

## Goals

- Quest Points (QP) replace Energy everywhere. No cap.
- Every task has an editable QP reward, like gold.
- Battle page = quest board: AI posts notices; each has a rank and a QP cost; starting one spends the QP.
- A quest is a text adventure run by Claude: scene text + choices; choices may carry an attribute/skill check
  that is always clickable and rolled by the game; Claude decides consequences, within game-enforced caps.
- Claude can start a fight with a monster from the Monster Manager, or create a new monster for it.
- Claude can give gold/XP/HP changes, give existing items, create new items (give one or not), and add
  recipes ("you found the recipe for X").
- Monster Manager page: create/edit/delete monsters (name, image, level, HP, ATK, DEF, XP, gold, drops).
- An active quest survives closing the app.

## Non-goals

- Changing the turn-based fight itself (`src/battle.ts` stays as it is).
- Multiplayer, quest chains across quests, or persistent world state between quests.
- Balancing the QP economy now — the player will tune costs later.

## Anti-goals

- Claude changing the hero directly or unchecked: every effect goes through the game, which clamps it.
- Claude inventing monsters/items that bypass the managers: anything it creates lands in them, tagged, editable.
- Quests that cost the player data: a failed Claude call must never lose quest progress or spent QP silently.

## Constraints (from the code)

- Claude is called through `ask()` in `src/ai/claude.ts`: one-shot request with a zod schema, either via the
  Claude subscription (`claude -p` through Tauri, desktop only) or an API key. No tool-use loop is available
  in subscription mode, and there is no conversation memory: each step resends the quest so far.
- Subscription calls take several seconds; the UI needs a "the quest-giver is writing…" state.
- Energy is referenced in: `Character.energy/maxEnergy` (types.ts), header bar (Header.tsx), level-up refill,
  Energy Tonic item (`effect.energy`), Item Manager effect field, seed.ts, `gainEnergy` in game.ts, `battleStart`.
- Bosses are referenced in: `BOSSES` (world.ts), `state.boss`, `damageBoss`/`bossHit`, cron rage, Board.tsx
  boss banner, `RANKS[].req.bosses`, achievements `boss1`/`boss3`, Analytics "Bosses slain", `stats.bossesDefeated`.
- Custom items already use `customItems` + `deletedItems` + `applyCatalog`; monsters should mirror that.

## Approaches considered

1. **Structured steps, game rolls and applies (picked).** Each step is one `ask()` call returning a fixed
   shape: narration, choices (each optionally with a check), and a list of typed effects. The game rolls
   checks, sends the outcome back, clamps every effect to the quest's rank caps and applies it. Works with
   both subscription and API key; caps are enforceable.
2. **Claude rolls and mutates freely.** Simpler prompt, but nothing can enforce limits; rejected.
3. **Tool-use agent loop** (Claude calls game functions). Not available via `claude -p`; rejected.

## Design

### Quest Points

- `Character.questPoints: number` replaces `energy`/`maxEnergy`. Save migration: `questPoints = energy`,
  drop the old fields.
- `Reward.qp: number` (default 1 for new and migrated tasks). Shown as an editable field next to gold in the
  task editor.
- Granted wherever `gainEnergy` is called today, but **on every completion / good-habit tap** at the task's
  `qp` amount, and taken back on undo (same symmetry as gold via `grant(..., -1)`). Simplest: fold `qp` into
  `grant()` alongside gold.
- Header: "🧭 Quest Points 12" with no bar.
- Energy Tonic becomes "Quest Scroll" (`effect.qp: 3`). Item Manager's "Energy" effect field becomes
  "Quest Points". Level-up no longer refills energy (just HP).

### Ranks for quests

Use the existing `RANKS` letters F, E, D, C, B, A, S. Per quest rank:

| Rank | QP cost | Bonus gold cap | Bonus XP cap | Max item rarity | Monster level range |
|------|---------|----------------|--------------|-----------------|---------------------|
| F | 2  | 30   | 40   | common    | 1–4   |
| E | 4  | 60   | 80   | uncommon  | 3–8   |
| D | 7  | 120  | 160  | uncommon  | 6–12  |
| C | 11 | 220  | 300  | rare      | 10–18 |
| B | 16 | 400  | 550  | epic      | 16–26 |
| A | 22 | 700  | 900  | epic      | 24–34 |
| S | 30 | 1200 | 1500 | legendary | 32+   |

The player may take quests up to one rank above their own. These numbers live in one table so the player
can tune them.

Created-item stat caps and created-monster stat caps scale with the same rank: use the existing built-in
items/monsters of the matching rarity/level as the reference (max of each stat among built-ins at that
rarity, or level range, ×1.2). Clamp, don't reject.

### Quest board (Battle page)

- Board shows saved notices (persisted in state as `questBoard: QuestNotice[]`).
- "Post new notices" asks Claude for 3 notices: `{ title, rank, summary, hook }`. Cost is from the rank table,
  never from Claude. Ranks limited to ≤ player rank + 1. Posting is free (rate is limited by the AI wait).
- Each notice: title, rank chip, summary, cost, "Take quest" (disabled if not enough QP), and a discard ×.
- Taking one spends QP, removes the notice, and creates the active quest. Only one active quest at a time;
  while one is active the board shows a "Continue quest" banner instead of Take buttons.

### Running a quest

State: `activeQuest: { notice, steps: QuestStep[], bonusGold, bonusXp, status: "running" | "won" | "failed" }`,
where each step stores the narration, the choices offered, the choice taken, any roll, and the effects applied.

Each step = one `ask()` call. Input: hero summary (level, rank, HP, attributes with levels, skills with levels,
gear names), the notice, all previous steps (narration + choice + roll result + effects), the remaining
reward budget, the list of monsters (id, name, level, short desc) within the rank's level range, and the item
list (id, name, rarity, kind) within the rank's rarity cap. Output schema:

```
narration: string
effects: Effect[]
choices: { text, check?: { stat: attribute-or-skill id, difficulty: number } }[]   // 2–4, empty when ended
end?: "won" | "failed"
```

Effect types (game validates and clamps each; unknown ids are dropped):

- `hp { amount }` — ±, damage capped at what keeps the hero above 0 during a quest (fainting is only from fights).
- `gold { amount }`, `xp { amount }` — counted against the quest's remaining bonus budget.
- `giveItem { itemId, qty }` — must exist and be ≤ rarity cap.
- `createItem { item, give: boolean, recipe?: { gold, mats } }` — new custom item (equip/consumable/material),
  stats and rarity clamped; `give: false` + recipe = "found a recipe". Saved to `customItems` with
  `fromQuest: true`. Recipe ingredients must be existing item ids.
- `fight { monsterId }` or `fight { newMonster }` — existing monster within level range, or a new one
  (clamped, saved to custom monsters with `fromQuest: true`). Starts the existing fight screen.

Flow per step:
1. Show narration, applied effects as small chips (e.g. "−8 HP", "+25 gold", "🗡️ Found: Rusted Saber"),
   and the choices. A choice with a check shows "🔍 Perception · 62%".
2. Choosing a checked option rolls locally: `chance = clamp(50 + 10·(statLevel − difficulty), 5, 95)`, where
   statLevel is `attrLevel(points).level` or `skillLevel(xp).level` and difficulty is Claude's number on the
   same scale. Result ("rolled 81 vs 62: FAILED") is shown and sent with the next request.
3. A `fight` effect opens the battle; its result (won / lost / fled, HP left) becomes the input to the next
   step. Monster XP/gold/drops are granted as in today's `battleEnd` (not counted against the bonus budget).
4. Quest ends when Claude returns `end` or after 8 steps (the prompt asks for 5–8; at step 8 the game demands
   an ending). On `won`: grant the base reward (fixed per rank: e.g. F 20 XP/15 gold, scaling ×2 per rank)
   plus a loot popup summarising everything gained. On `failed`: no base reward; keeps what was found.
5. Every call failure shows "Try again" on the same step; nothing advances or is lost. "Abandon quest" is
   available (no refund).

Saving: `activeQuest` and `questBoard` live in `GameState`, so the normal save covers them.

### Monster Manager

- New sidebar page "Monsters", built from Item Manager's structure: list of monster cards (image or emoji,
  name, level, HP/ATK/DEF, XP/gold) and an editor modal.
- Fields: name, emoji, image (gallery picker + AI icon generation reused from Item Manager), level, HP, ATK,
  DEF, XP, gold, drops (item + chance %), short description (used in Claude's monster list).
- Data: built-in `ZONES` monsters become the built-in catalogue (flat list, zones dropped). `customMonsters`
  + `deletedMonsters` in state, applied like `applyCatalog`. Quest-created monsters carry a "found on a
  quest" tag.
- `Monster` gains `img?`, `desc?`, `custom?`, `fromQuest?`.

### Removed

- Zones UI, Hunting Grounds, boss quests: `BOSSES`, `state.boss`, `damageBoss`, `bossHit`, cron rage, boss banner
  on the dailies board, `startBoss`/`abandonBoss` actions.
- **Builder's call:** `RANKS[].req.bosses` becomes `req.quests` (same numbers) counted from a new
  `stats.questsCompleted` (successful quests). Achievements `boss1`/`boss3` become "Complete a quest" /
  "Complete 10 quests". Analytics "Bosses slain" → "Quests completed". Migration: `questsCompleted =
  bossesDefeated`.

### Calls made while writing this up (not discussed)

- Losing a fight inside a quest applies today's loss penalty (−5 HP) and Claude narrates what follows; it may
  end the quest as failed but doesn't have to.
### Pictures for things Claude creates (player request)

- `createItem` and `fight { newMonster }` also carry `iconPrompt`: a 1–2 sentence look description written
  by Claude in the same step (no extra call), stored on the created item/monster.
- New AI setting **"Draw quest creations with ComfyUI"** (off by default), next to the other AI settings.
  When on, each creation is drawn in the background with the existing `generateIcon` pipeline
  (`iconPositive`/`iconNegative`, the icon checkpoint from settings) and saved as its `img`. The quest
  doesn't wait for it; the emoji shows until the picture is ready.
- When ComfyUI isn't running, the quest shows "ComfyUI is off — Start it" using the same start/offline
  handling the Item Manager uses (`ComfyOffline`, the launcher setting); the creation keeps its emoji and
  its saved `iconPrompt`.
- With the setting off, each creation's chip in the quest has a "🎨 Draw" button that does the same thing on
  demand. In the Item/Monster Manager the saved `iconPrompt` pre-fills the image prompt.

## Left to the builder

- Prompt wording and tone (light isekai/RPG adventure-guild flavour).
- Exact UI layout of the quest screen and board, following the current dark card-less style.
- Exact base-reward numbers and stat-cap multiplier, kept in one table.
- Tests: the roll formula, effect clamping/validation, QP grant/undo symmetry, save migration.
