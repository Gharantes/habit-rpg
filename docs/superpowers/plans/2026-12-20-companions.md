# Companions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quest narrator can invite companions; accepted ones live on a Companions page (picture, personality, gear, up to 2 active) and appear in later quests' narration.

**Architecture:** A new `recruit` quest effect goes through the existing clamp → apply pipeline (`src/quest/rules.ts`, `applyQuestEffect` in `src/game.ts`). Companions are `GameState.companions`, changed only through reducer actions. Pictures reuse the hero pipeline in `src/ai/jobs.ts` (Claude-expanded tags + gear looks + outfit rules, drawn by ComfyUI with the hero's model).

**Tech Stack:** React 19, TypeScript, zod, Vite; tests are assert scripts in `tests/logic.test.ts` run by `npm test`.

**Spec:** `docs/superpowers/specs/2026-12-20-companions-design.md`

## Global Constraints
- Max 2 active companions. Max 1 `recruit` effect per quest (counting earlier steps).
- Companions never affect fights or checks.
- No animal companions; same 6 slots as the hero (`head, torso, legs, feet, weapon, offhand`).
- Picture redraw is manual only; equip switches to a cached picture for that outfit if one exists.
- Companion pictures use the hero's model (`character.ai.model`) and `aiSettings(s).style`. Never pick a model.
- Old saves load with `companions: []`.
- Commit after each task (project CLAUDE.md), with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. Releasing a companion with gear on: gear returns to the hero's inventory, not lost. (Task 1 test)
2. Activating a 3rd companion: refused, the other two stay active. (Task 1 test)
3. Picking a choice while an invitation is unanswered: refused by the reducer. (Task 1 test)
4. Narrator sends 2 recruits in one step, or one in a later step after an earlier invite: only the first ever is kept. (Task 1 test)
5. Abandoning a quest with an unanswered invite: no companion added, nothing breaks. (Task 1 test)

---

### Task 1: Companion state, recruit effect and reducer actions

**Files:**
- Modify: `src/types.ts`, `src/quest/rules.ts`, `src/game.ts`, `src/storage.ts`, `src/seed.ts`
- Test: `tests/logic.test.ts`

**Interfaces:**
- Produces in `src/types.ts`:
  ```ts
  export interface RecruitSpec { name: string; personality: string; looks: string; gender?: string; age?: number }
  export interface Companion extends RecruitSpec {
    id: string; active: boolean; equipment: Partial<Record<Slot, string>>;
    tags: string; base: { top: string; bottom: string; shoes: string }; seed: number;
    image: string | null; outfitKey: string | null; gallery: Record<string, string>; lastPrompt?: string;
  }
  ```
  `QuestEffect` gains `| { type: "recruit"; recruit: RecruitSpec }`.
  `QuestStep` gains `invite?: RecruitSpec & { answer?: "accepted" | "declined" }`.
  `GameState` gains `companions: Companion[]`.
- Produces in `src/game.ts` `Action`:
  `answerInvite { accept: boolean }`, `companionEquip { id; itemId }`, `companionUnequip { id; slot: Slot }`,
  `companionActive { id; active: boolean }`, `releaseCompanion { id }`,
  `companionImage { id; outfitKey: string; image: string; prompt?: string; tags?: string; base?: Companion["base"] }`.
- Produces `export const MAX_ACTIVE_COMPANIONS = 2` and `export function companionOutfitKey(c: Companion): string` (same format as `outfitKey` in jobs.ts: slots joined by `|`, `-` for empty) in `src/game.ts`.

- [ ] **Step 1: Write failing tests** in `tests/logic.test.ts` (new section `// ---- Companions`), on a state with a running quest (build it the way existing quest tests do):
  - `clampEffects` with two recruit effects returns one; with `q.steps` already holding a step with `invite`, returns none; name/personality/looks trimmed and capped (name ≤ 40 chars, others ≤ 600).
  - `questStep` with a recruit effect sets `step.invite` and leaves `s.companions` empty.
  - `questPick` while `step.invite` has no answer: state unchanged (`step.picked` undefined).
  - `answerInvite {accept:true}`: `companions.length === 1`, `active === false`, `invite.answer === "accepted"`, image null, gallery `{}`; a second `answerInvite` does nothing.
  - `answerInvite {accept:false}`: `invite.answer === "declined"`, no companion.
  - `companionActive` on 3 companions: third stays `false`.
  - `companionEquip` moves an owned equip item out of inventory into the slot; equipping over it returns the old one; `companionUnequip` returns it.
  - With `gallery[companionOutfitKey(after)]` set, equip switches `image` to it; without, `image` unchanged.
  - `releaseCompanion` with gear: companion gone, gear back in inventory.
  - `abandonQuest` with pending invite: `activeQuest === null`, `companions` empty.
  - `normalize` of a save without `companions` → `[]`; `serialize`→`normalize` round-trip keeps a companion.

- [ ] **Step 2: Run** `npm test` — Expected: FAIL (types/actions missing).

- [ ] **Step 3: Implement.**
  - `clampEffects` case `recruit`: keep only if no earlier recruit in this call and no `q.steps.some(st => st.invite)`; trim/cap strings; drop if name empty.
  - `applyQuestEffect` case `recruit`: `step.invite = { ...e.recruit }`.
  - `questPick`: also `break` when `step.invite && !step.invite.answer`.
  - `answerInvite`: last step of running quest with unanswered invite; on accept push a Companion (`id: uid()`, `seed: Math.floor(Math.random()*1e9)`, `tags: ""`, `base: {top:"",bottom:"",shoes:""}`, empty equipment/gallery), `log(s, "🤝", \`${name} joined you.\`)`, `fx`.
  - Equip actions mirror hero `equip`/`unequip` (reuse `addItem`), then `image = gallery[companionOutfitKey(comp)] ?? image` and set `outfitKey` when switched.
  - `companionImage` mirrors `aiImage`; also store `tags`/`base` when given.
  - `normalize`: `companions: Array.isArray(r.companions) ? r.companions : []`; seed: `companions: []`.

- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit` — Expected: PASS, no type errors.

- [ ] **Step 5: Commit** — `git commit -m "Companions: state, recruit effect, reducer actions"`

### Task 2: Narrator knows companions and can invite

**Files:**
- Modify: `src/ai/quest.ts`, `src/ai/jobs.ts` (`DEFAULT_AI.questStepPrompt`)
- Test: `tests/logic.test.ts`

**Interfaces:**
- Consumes: `Companion`, `QuestStep.invite`, `recruit` effect from Task 1.

- [ ] **Step 1: Write failing tests**: `questContext` of a state with one active and one inactive companion contains `COMPANIONS` and the active one's name, personality and equipped item name, and not the inactive one's name; with no active companions it contains `COMPANIONS: none`. A step with `invite` answered `"declined"` produces a line containing the invitee's name and `DECLINED`; one with an unanswered invite never reaches the narrator (no test needed).

- [ ] **Step 2: Run** `npm test` — Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `questContext`: after `Equipped:`, add `COMPANIONS travelling with the hero (they talk and act in the story, never help in fights or checks): <name — personality — equipped: …>` or `COMPANIONS: none`. Per step, after effects: `"<name> offered to join: the hero ACCEPTED|DECLINED."`. Add `A companion invitation was already offered this quest.` when any step has one, else `You may invite one new companion this quest (recruit effect).`
  - `Effect` zod union: `recruit` with `name`, `personality` ("2-3 sentences: temperament, manner of speaking, what they want"), `looks` ("1-2 plain sentences on appearance, a person, no clothing"), optional `gender`, `age`. Map to `{ type: "recruit", recruit: {...} }` in `nextStep`.
  - `describeEffect` case `recruit`: `` `${e.recruit.name} offered to join` ``.
  - `questStepPrompt` new bullet: `- Companions listed in the context travel with the hero: give them lines and reactions that fit their personality. They never fight, help in fights or affect checks.` and `- When it fits the story, a character the hero meets may offer to join (recruit effect, a person, never an animal). At most one per quest.`
  - Note: saves keep their own `questStepPrompt`; check how `migrateQuestStyle` in storage updates old default prompts and add the new default the same way if it replaces unchanged defaults.

- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit` — Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "Companions: narrator context and recruit effect"`

### Task 3: Companion pictures

**Files:**
- Modify: `src/ai/jobs.ts`
- Test: `tests/logic.test.ts`

**Interfaces:**
- Consumes: `Companion`, `companionOutfitKey`, `companionImage` action.
- Produces: `export async function companionPrompt(s: GameState, comp: Companion, model: string): Promise<{ tags: string; base: Companion["base"]; positive: string }>` and `export async function drawCompanion(s: GameState, dispatch: (a: Action) => void, id: string): Promise<void>`. Job `kind` gains `"companion"`, label `"Drawing <name>…"`.

- [ ] **Step 1: Write failing test**: with `claudeVia: "api"` and no key (Claude not ready), `companionPrompt` for a companion with `looks: "tall woman, red braid"`, a torso item equipped and empty tags returns `positive` containing `red braid` and that item's look, and `tags` non-empty.

- [ ] **Step 2: Run** `npm test` — Expected: FAIL.

- [ ] **Step 3: Implement.** Extract the body of `heroPrompt` into a shared `lookPrompt(s, who: { tags; description; gender?; age?; base }, gear: Partial<Record<Slot,string>>, model)`; `gearLooks` takes an equipment map (hero passes `s.character.equipment`). Without cached tags, Claude-ready → `expandCharacter` (keep its `top/bottom/shoes` as `base` for companions); not ready → description as tags, base `{top:"simple shirt",bottom:"trousers",shoes:"boots"}`. `drawCompanion`: error `"Pick an image model for your hero first."` when `character.ai?.model` is empty; draws with `run("companion", …)` and the hero's `p.hero` size + `heroNegative`; dispatches `companionImage` with key, image, prompt, tags, base. Hero behaviour must not change (existing tests stay green).

- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit` — Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "Companions: pictures via the hero pipeline"`

### Task 4: Companions page and invitation card

**Files:**
- Create: `src/components/CompanionsView.tsx`
- Modify: `src/components/Header.tsx` (View + GAMER entry `["companions", "🐾", "Companions"]` after `hero`), `src/App.tsx`, `src/components/BattleView.tsx`, `src/styles.css`

**Interfaces:**
- Consumes: Task 1 actions, `drawCompanion`, `useAiImage`, `useJob`, `ItemIcon`, `MAX_ACTIVE_COMPANIONS`.

- [ ] **Step 1: Build the page.** Empty state: "No companions yet. Characters you meet on quests may offer to join you." Per companion card: picture (`stale` class when `outfitKey !== companionOutfitKey(c)`; placeholder + Draw button when none), name, personality, 6 slot buttons (click → pick from owned equip items for that slot, reuse the item picker pattern on HeroView; right-click unequip), Redraw button (disabled while `isBusy()`, shows job errors), Active toggle (disabled with hint "2 already active" at the cap), Release (confirm via the app's `ask` helper; says gear returns to the bag).
- [ ] **Step 2: Invitation card in BattleView.** When the last step has `invite` without answer: card with name, looks, personality, Accept/Decline (dispatch `answerInvite`); choices and the custom-action box disabled until answered. After accepting, show "Joined — find them on the Companions page".
- [ ] **Step 3: Verify.** `npm test`, `npm run build` — Expected: PASS. Then run the app (`npm run app`), play a quest until an invite appears (or inject one via a test save), accept, open Companions, activate, equip, Redraw, start a new quest and confirm the narrator mentions the companion.
- [ ] **Step 4: Commit** — `git commit -m "Companions page and quest invitation card"`
