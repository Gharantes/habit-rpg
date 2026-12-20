# Companions — design

## Intent
Quests should feel like a story you live through with people you met in earlier quests, not a solo errand.
The narrator can introduce characters who offer to join; accepted ones live on a Companions page,
up to 2 come along on later quests and talk and act in the narration.

## Goals
- Companions page: picture, name, personality (AI-written), 6 gear slots, Active toggle (max 2), Release.
- During a quest step the narrator may add an invitation; the player accepts or declines.
- Active companions are in the narrator's context and take part in the story.
- Gear shows on the companion's picture, same system as the hero picture; redraw is manual.

## Non-goals (for now)
- Companions in battles or affecting skill checks.
- Animal companions or any per-type rules: companions are people, same 6 slots as the hero.
- Tuning recruit rarity (kept easy for testing: at most one invitation per quest).

## Approaches
1. **Recruit as a new quest effect (picked).** One more effect type in the step reply, applied by the
   reducer like createItem. Fits the existing clamp/apply pipeline and narrator context.
2. Separate Claude call after each step asking "should someone join?" — extra cost and latency, and the
   narrator wouldn't control the story beat.
3. Hand-made companions only — doesn't meet "AI introduces them during quests".

## Design
- **Data:** `GameState.companions: Companion[]` (old saves → `[]`). A Companion has id, name, personality,
  looks (plain description), equipment (slot → item id), active flag, and the hero's picture fields:
  tags, base outfit, fixed seed, image, outfitKey, gallery (outfit key → image), lastPrompt.
- **Invitation:** effect `{ type: "recruit", name, personality, looks, gender?, age? }`. Clamp drops it if the
  quest already had one. Applying it stores it on the step as a pending invitation. The step shows a card
  "Name wants to join you — Accept / Decline"; choices wait until it's answered. The narrator's context
  says what was answered. Accepting adds the companion (inactive) and logs it; declining only marks the step.
- **Picture:** same pipeline as the hero: Claude expands looks into tags + base outfit, gear looks are merged
  with the outfit rules, drawn with the hero's image model and the art-style setting, fixed seed per companion.
  Equipping/unequipping switches to the cached picture for that outfit if one exists; otherwise the old picture
  stays, marked out of date, until the player clicks Redraw. No picture yet → Draw button (no auto-draw).
- **Gear:** equip/unequip on a companion moves items to and from the hero's inventory, like hero equip.
- **Page:** new 🐾 Companions tab under Hero in the ribbon. Card per companion; activating a third is refused.
- **Narrator:** context lists active companions (name, personality, gear). Step prompt: give them lines and
  reactions, never help in fights or checks; may invite at most one new companion per quest, only when the
  story makes it natural, and never an animal.

## Left to the builder
Card layout and styling (match existing cards), exact wording of the prompt additions.
