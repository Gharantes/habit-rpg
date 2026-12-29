# Habit RPG

A desktop habit tracker and to-do list with RPG progression. Built with Electron, React and TypeScript.

## Run

```
npm install
npm run app       # dev mode with hot reload
npm run bundle    # installer for this system -> release/
npm test          # game-rule and save checks
```

## How it plays

| Thing      | What it is                                                     | Reward / penalty |
|------------|----------------------------------------------------------------|------------------|
| Habits     | Repeatable actions: tap **+** or **−** any time                | + grants XP, gold, attribute and skill points; − costs HP |
| Dailies    | Recurring tasks: daily, weekly, monthly or every N days. A daily can need several completions (counter) and can have a time window | Rewards on completion. Streak bonus +2% per day (max +50%). A missed due day costs HP at rollover |
| To-Dos     | One-off tasks with a due date, priority and checklist          | Rewards on completion |
| Rewards    | Your own real-life treats                                      | Cost gold |
| Daily Quest| Objectives such as "complete 3 tasks", "earn 50 XP" or manual counters | Bonus when cleared. Failing it costs 10 HP and halves XP & gold until the next quest is cleared |

* **Tasks:** each task has its own XP, gold, attribute and skill gains. Picking a difficulty fills in suggested values. Tasks can also have a category and a background image. Unchecking a task refunds exactly what it granted.
* **Character:** a 2D paper-doll hero (LPC sprites) that you can customise and dress in the gear you equip. Each level-up gives 3 stat points to spend on attributes.
* **Gear and items:** finished tasks can drop materials. Use them in crafting recipes, or buy gear and potions at the daily market, which restocks every day.
* **Battles:** fights cost energy, which you earn by doing tasks. They are turn-based (attack, power strike, bolt, defend, potion, flee) and take place across five zones that unlock by level.
* **Boss quests:** you damage a boss by finishing real tasks over several days. Every daily you miss lets the boss hit you back.
* **Ranks F → S:** promote after an evaluation of your level, tasks, streaks and achievements. A higher rank unlocks tougher bosses and better market stock.
* **Achievements:** 30 of them, with gold rewards and titles you can display.
* **Analytics:** XP and tasks per day, completion rates and habit tallies, viewable by day, week, 2 weeks or month.
* **Settings:** day-start hour, rest mode, max HP, portrait and banner, attributes, skills, Daily Quest objectives, export and import.

The save file is `%APPDATA%\com.local.habitrpg\save.json`. The previous version is kept as `save.bak.json` alongside it. Saves from older versions are migrated automatically.

With [app-launcher](https://github.com/Gharantes/app-launcher) on the computer, the Claude access is shared with its other apps: changing it here changes it there too. A change made in the launcher shows up the next time this app starts.

## Sync

Settings → Sync keeps the game the same on all your computers, through the small service in [obsidian-clone's sync-server](https://github.com/Gharantes/obsidian-clone/tree/main/sync-server), on your own Cloudflare account. With app-launcher on the computer, both apps use one address and key.

- It syncs when the app starts or gets the focus, a few seconds after a change, every 5 minutes, and as you quit: the app may keep running for up to 20 seconds without a window.
- Playing on two computers before they sync loses nothing: what you did on each is put in order and played again (`src/sync/merge.ts`). A daily done on both counts once; clicks on a no-limit one all count. What the combined game can't afford is not bought, and a quest continued on both keeps the steps that were taken first.
- The Claude access, the ComfyUI address and its launcher stay on each computer.

## Release

1. Raise `version` in `package.json` (`npm version 0.2.0 --no-git-tag-version`), commit and push `main`.
2. Run `gh workflow run release.yml`, or press *Run workflow* on GitHub → Actions → Release.

GitHub runs the checks, builds the Windows and Linux installers and publishes them as a release. app-launcher finds it from there.

## Code map

* `src/game.ts`: all rules (reducer, XP curve, day rollover, quests, loot, ranks). Pure functions, tested in `tests/logic.test.ts`.
* `src/battle.ts`: turn-based combat engine.
* `src/data/`: items, recipes, zones, monsters, bosses, ranks and achievements.
* `src/sprites/`: baked LPC sprite layers plus the runtime palette recolouring. `tools/bake_sprites.py` regenerates them.
* `src/components/`: UI (Board, TaskEditor, HeroView, BattleView, StatusView, AnalyticsView, SettingsView…).
* `src/sync/`: combines the saves of several computers (`merge.ts`) and decides when to sync (`run.ts`).
* `electron/`: the desktop window (`main.js`) and what it can do on the computer (`backend.js`: saves, exports, images, Claude Code; `sync.js`: the sync service). Set `HABIT_RPG_DIR` to an empty folder to run it without touching your save.

Sprite credits: see `CREDITS-SPRITES.md` (LPC artists, CC-BY-SA / GPL / OGA-BY).
