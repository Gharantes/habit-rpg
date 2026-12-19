# Habits into Dailies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the Habit task kind; dailies gain No limit, Negative and a chart choice; old habits convert on load.

**Architecture:** `Daily` gets `negative`, `chart`, `counts`; `target: 0` means no limit. The existing `dailyStep` action handles per-click dailies (no-limit or negative); the `habit` action and `Habit` type are deleted. `normalize` converts saved habits.

**Tech Stack:** React 19, TypeScript, Vite; tests in `tests/logic.test.ts` via `npm test` (plain `node:assert`).

**Spec:** `docs/superpowers/specs/2026-12-18-habits-into-dailies-design.md`

## Global Constraints
- `target: 0` = no limit. A daily is "per-click" when `target === 0 || negative`.
- Per-click dailies: never a missed-day HP loss, boss rage, or streak.
- Chart values reuse schedule names: `chart?: "daily" | "weekly" | "monthly"` (week grid / day strip / month calendar, same as today's `DailyChart` mapping).
- Stats keep working: positive click → `stats.habitUps++`, `day(s).ups++`; negative click → `stats.habitDowns++`, `day(s).downs++`.

## Review Focus
- Old save with a habit that has both + and − → two dailies, history in each, no duplicate ids.
- Negative capped daily at its target → further clicks do nothing (no extra HP loss).
- Undo at count 0 → no-op (no refund, no HP gain).
- Day change with a per-click daily untouched yesterday → no HP loss, not listed as missed.
- No-limit daily's `counts` older than 90 days pruned by cron.

---

### Task 1: Model, rules, migration (logic)

**Files:**
- Modify: `src/types.ts`, `src/game.ts`, `src/storage.ts`, `src/seed.ts`
- Test: `tests/logic.test.ts`

**Interfaces:**
- Produces: `Daily.negative?: boolean`, `Daily.chart?: "daily" | "weekly" | "monthly"`, `Daily.counts: Record<string, number>`; `export const perClick = (t: Daily) => t.target === 0 || !!t.negative` in `game.ts`; action `{ type: "dailyStep"; id; delta: 1 | -1 }` (existing) now covers per-click dailies. `Habit`, `"habit"` kind and `{ type: "habit" }` action removed.

- [ ] **Step 1: Rewrite the habit tests in `tests/logic.test.ts`** to use converted seed dailies via `dailyStep`:
  - Water (no-limit): 10× `dailyStep +1` → level 2, `xp === 120 - xpToNext(1)`, `statPoints === 3`, `counts[today] === 10`.
  - Doomscrolling (no-limit, negative, hpPenalty 3): `+1` → hp −3, `stats.habitDowns === 1`; `-1` → hp restored.
  - Undo at count 0 → state unchanged (hp, xp, gold).
  - Capped negative (target 1): second `+1` → hp unchanged.
  - Cron next day with per-click dailies untouched → hp unchanged by them.
  - `normalize` of a raw save containing `{kind:"habit", up:true, down:true, log:{[today]:{up:2,down:1}}, ...}` → two dailies: one `target 0` with `counts[today]===2`, one `negative` with `counts[today]===1`, distinct ids.
  - Replace line 116's `habit` dispatch likewise.
- [ ] **Step 2: Run `npm test`** — expect compile/assert failures.
- [ ] **Step 3: Types** — delete `Habit`, add the three `Daily` fields, `Task = Daily | Todo`.
- [ ] **Step 4: `game.ts`** — `newTask("daily")` adds `counts: {}`; drop `"habit"` from `newTask` and the action union. In `dailyStep`, when `perClick(t)`: `+1` → if capped and `counts[today] >= target` break; else counts++, then positive: old habit-up body (`grant(effective(reward))`, first-click energy, `damageBoss(bossHit(s, r, 0.5))`); negative: `hurt(hpPenalty)`. `-1` with count > 0 → counts−−, positive: `grant(effective(reward), -1)`; negative: heal `hpPenalty` capped at max HP. In `cron`: per-click dailies prune `counts` older than 90 days and `continue` before the missed-day loop. Replace remaining `t.kind === "habit"` checks (line ~651) with `perClick`.
- [ ] **Step 5: `storage.ts` normalize** — raw `kind === "habit"` → build dailies from `newTask("daily")` defaults plus the habit's base fields: up → `target 0`, `counts` from `log[k].up` (keep id); down → `negative true`, `target 0`, `hpPenalty` kept, `counts` from `log[k].down` (keep id if up was false, else `uid()`). Drop zero entries. Also `dt.counts ??= {}`.
- [ ] **Step 6: `seed.ts`** — `habit()` helper returns a no-limit (or negative) daily.
- [ ] **Step 7: Run `npm test`** — PASS. `npx tsc --noEmit` will still fail in components; that's Task 2.
- [ ] **Step 8: Commit** `Dailies: no-limit & negative dailies replace habits (logic)`.

### Task 2: UI

**Files:**
- Modify: `src/components/Board.tsx`, `src/components/TaskEditor.tsx`, `src/components/AnalyticsView.tsx`, `src/App.tsx`, `src/styles.css`; any other `"habit"` reference `npx tsc --noEmit` reports.

**Interfaces:**
- Consumes: Task 1 fields, `perClick`, `dailyStep`.

- [ ] **Step 1: `DailyCard`** — per-click dailies: left button `+` (reuse `.hbtn up`; `.hbtn down` look when negative) dispatching `dailyStep +1`; meta shows `×N today` (and `/target` when capped); small `−` undo when today's count > 0; no streak chip, no "not due" chip.
- [ ] **Step 2: `DailyChart`** — chart type = `perClick(t) ? t.chart ?? "daily" : t.schedule.type`. Per-click cells: `done` when `counts[k] > 0`, else `off`/`future` (never `missed`); set `--n` = `min(1, counts[k] / max)` for shading; negative uses red (`var(--hp)`) as `--c`.
- [ ] **Step 3: Board/App** — delete `HabitCard`, the habits page, its category chips and `"habits"` from `BoardPage`; remove Habits from `NAV`, default view `"dailies"` (old `#habits` hash falls back to it).
- [ ] **Step 4: TaskEditor** — remove habit kind/label/up-down UI; times-per-day gets a "No limit" option (→ `target 0`); "Negative" checkbox (shows HP penalty field); when no-limit, replace schedule picker with chart picker (Day grid / Week strip / Month) and set `schedule: {type:"daily"}`.
- [ ] **Step 5: AnalyticsView** — habit table rows from no-limit dailies using `counts` (positive → ups, negative → downs).
- [ ] **Step 6: Verify** — `npm run build` passes; `npm test` passes; run the app and click a no-limit, a negative and a capped daily, check charts and that old habits appear.
- [ ] **Step 7: Commit** `Dailies: UI for no-limit/negative dailies; remove Habits page`.
