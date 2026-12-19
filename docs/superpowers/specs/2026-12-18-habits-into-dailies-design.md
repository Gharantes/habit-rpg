# Habits folded into Dailies

## Why
Habits and Dailies overlap. One page and one card type for everything recurring.

## Goals
- A daily can be **No limit**: click as often as you like, each click pays the reward.
- A daily can be **Negative**: each click costs HP (`hpPenalty`) instead of paying. Works capped or no-limit.
- No-limit dailies pick their history chart: **day strip / week grid / month calendar**.
- Existing habits convert automatically; the Habits page, `Habit` type and habit editor are removed.

## Non-goals / anti-goals
- Never penalise skipping a no-limit or negative daily (no missed-day HP loss, no boss rage, no streak).
- Don't lose any habit history or stats on conversion.

## Approaches
- **A (picked):** habits become dailies with new fields. One model, as the user described it; negative works on capped dailies too.
- B: keep `Habit`, render it on the Dailies page. Less code, but two task kinds stay and "negative" would be habit-only.

## Design
- `Daily` gains: `target: 0` = no limit; `negative?: boolean`; `chart?: "daily" | "weekly" | "monthly"` (same chart mapping as schedule types); `counts: Record<dateKey, number>` (clicks per day).
- **Positive no-limit click:** grants `effective(reward)` (no streak bonus), counts++, first click of the day gives energy + loot, boss hit at half strength — same as today's habit "+". Counts toward `stats.habitUps` / day `ups`.
- **Negative click:** `hurt(hpPenalty)`, counts++, counts toward `stats.habitDowns` / day `downs`. Capped negative stops at target.
- **Undo (−1):** shown when today's count > 0; reverses one click (refunds reward or restores HP).
- **Cron:** no-limit and negative dailies are skipped by the missed-day penalty and have no streak.
- **Card:** no-limit shows a `+` button (red `−`-style for negative) and "×N today"; capped keeps the ring. Chart cells shade by count for no-limit; red tint for negative.
- **Editor:** "Times per day" gets a No limit option; Negative checkbox; when No limit, the schedule picker is replaced by the chart picker (schedule fixed to every day).
- **Migration (storage load):** habit with up → no-limit daily (`counts` = `log.up`); with down → no-limit negative daily (`counts` = `log.down`, keeps `hpPenalty`); both → two dailies. Seed data updated the same way.
- **App:** Habits nav entry removed, default view Dailies. Status/Analytics habit table lists no-limit dailies.

## Left to the builder
- Exact styling of the + button and count badge, matching the current Habits card.
- Calls made by Claude (user may correct): undo exists for no-limit; habit category filter goes away with the page (Dailies dropped it in b77e703).
