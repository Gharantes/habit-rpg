# Habit RPG

A desktop habit tracker / to-do list with RPG progression. Built with Tauri 2, React and TypeScript.

## Run

```
npm install
npm run app       # dev mode with hot reload
npm run bundle    # release build -> src-tauri/target/release/bundle/nsis/*-setup.exe
npm test          # game-rule checks
```

## How it plays

| Thing      | What it is                                      | Reward / penalty                                        |
|------------|-------------------------------------------------|---------------------------------------------------------|
| Habits     | Repeatable actions: tap **+** or **−** any time  | + grants XP/gold/attributes; − costs HP                  |
| Dailies    | Recurring (chosen weekdays or every N days)      | Rewards on completion; streak bonus +2%/day (max +50%); missing one on a due day costs HP at rollover |
| To-Dos     | One-offs with due date, priority, checklist      | Rewards on completion                                   |
| Rewards    | Your own real-life treats                        | Cost gold                                               |

* Every task has its own XP, gold and per-attribute gains. Picking a difficulty fills in suggested values.
* Attributes (Strength, Intellect, Vitality, Spirit, Charisma by default) can be renamed, recolored, added or removed in Settings.
* Unchecking a task refunds exactly what it granted.
* Level up restores HP. At 0 HP you faint: you lose the current level's XP and 10% of your gold.
* Settings: day-start hour (for night owls), rest mode (no damage), max HP, portrait/banner, export/import.

Save file: `%APPDATA%\com.local.habitrpg\save.json`. The previous version is kept as `save.bak.json` alongside it.

## Code map

* `src/game.ts`: all rules (reducer, XP curve, day rollover). Pure and tested in `tests/logic.test.ts`.
* `src/components/`: UI (Board, TaskEditor, CharacterView, SettingsView…).
* `src-tauri/src/lib.rs`: file save/load/export commands.
