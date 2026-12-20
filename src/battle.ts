// Turn-based battle engine (pure; the UI drives it and reports the result).
import type { Monster } from "./data/monsters";

export interface Fighter {
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  atk: number;
  mag: number;
  def: number;
  crit: number;
}

export interface BattleState {
  player: Fighter;
  monster: Monster;
  monsterHp: number;
  turn: number;
  defending: boolean;
  potions: number;
  potionsUsed: number;
  log: string[];
  over: null | "won" | "lost" | "fled";
}

export type Move = "attack" | "power" | "bolt" | "defend" | "potion" | "flee";

export const MOVES: Record<Move, { label: string; icon: string; mana: number; desc: string }> = {
  attack: { label: "Attack", icon: "⚔️", mana: 0, desc: "A reliable weapon strike." },
  power: { label: "Power Strike", icon: "💥", mana: 4, desc: "1.8× damage, 85% accuracy." },
  bolt: { label: "Arcane Bolt", icon: "🔮", mana: 5, desc: "Magic damage that ignores armor." },
  defend: { label: "Defend", icon: "🛡️", mana: 0, desc: "Halve the next hit and recover 3 mana." },
  potion: { label: "Potion", icon: "🧪", mana: 0, desc: "Drink a Health Potion (+20 HP)." },
  flee: { label: "Flee", icon: "🏃", mana: 0, desc: "70% chance to escape." },
};

export function startBattle(player: Fighter, monster: Monster, potions: number): BattleState {
  return {
    player: { ...player },
    monster,
    monsterHp: monster.hp,
    turn: 1,
    defending: false,
    potions,
    potionsUsed: 0,
    log: [`A wild ${monster.name} appears!`],
    over: null,
  };
}

const vary = (n: number, rnd: () => number) => n * (0.85 + rnd() * 0.3);

export interface TurnResult {
  state: BattleState;
  /** what happened, for animations */
  playerHit: number | null;
  playerCrit: boolean;
  monsterHit: number | null;
  missed: boolean;
}

export function canUse(b: BattleState, m: Move) {
  if (b.over) return false;
  if (m === "potion") return b.potions > 0 && b.player.hp < b.player.maxHp;
  return b.player.mana >= MOVES[m].mana;
}

export function takeTurn(prev: BattleState, move: Move, rnd: () => number = Math.random): TurnResult {
  const b: BattleState = { ...prev, player: { ...prev.player }, log: [...prev.log] };
  const p = b.player;
  const m = b.monster;
  let playerHit: number | null = null;
  let playerCrit = false;
  let missed = false;
  b.defending = false;
  p.mana -= MOVES[move].mana;

  switch (move) {
    case "attack":
    case "power": {
      if (move === "power" && rnd() > 0.85) {
        missed = true;
        b.log.push("Your Power Strike misses!");
        break;
      }
      playerCrit = rnd() * 100 < p.crit;
      let dmg = Math.max(1, p.atk - m.def * 0.5) * (move === "power" ? 1.8 : 1);
      dmg = Math.round(vary(dmg, rnd) * (playerCrit ? 1.75 : 1));
      playerHit = dmg;
      b.monsterHp = Math.max(0, b.monsterHp - dmg);
      b.log.push(`${playerCrit ? "Critical! " : ""}You hit ${m.name} for ${dmg}.`);
      break;
    }
    case "bolt": {
      const dmg = Math.round(vary(p.mag * 1.6, rnd));
      playerHit = dmg;
      b.monsterHp = Math.max(0, b.monsterHp - dmg);
      b.log.push(`Arcane Bolt sears ${m.name} for ${dmg}.`);
      break;
    }
    case "defend":
      b.defending = true;
      p.mana = Math.min(p.maxMana, p.mana + 3);
      b.log.push("You brace yourself.");
      break;
    case "potion":
      b.potions--;
      b.potionsUsed++;
      p.hp = Math.min(p.maxHp, p.hp + 20);
      b.log.push("You drink a potion (+20 HP).");
      break;
    case "flee":
      if (rnd() < 0.7) {
        b.over = "fled";
        b.log.push("You escaped!");
        return { state: b, playerHit, playerCrit, monsterHit: null, missed };
      }
      b.log.push("You couldn't get away!");
      break;
  }

  if (b.monsterHp <= 0) {
    b.over = "won";
    b.log.push(`${m.name} is defeated!`);
    return { state: b, playerHit, playerCrit, monsterHit: null, missed };
  }

  // monster's turn
  let hit = Math.max(1, m.atk - p.def * 0.6);
  hit = Math.round(vary(hit, rnd) * (b.defending ? 0.5 : 1));
  p.hp = Math.max(0, p.hp - hit);
  b.log.push(`${m.name} strikes you for ${hit}.`);
  p.mana = Math.min(p.maxMana, p.mana + 1);
  b.turn++;
  if (p.hp <= 0) {
    b.over = "lost";
    b.log.push("You were knocked out…");
  }
  return { state: b, playerHit, playerCrit, monsterHit: hit, missed };
}
