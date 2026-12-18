import { ask } from "../ask";
import { useRef, useState } from "react";
import { canUse, MOVES, startBattle, takeTurn, type BattleState, type Move } from "../battle";
import { useGame } from "../context";
import { ITEMS } from "../data/items";
import { BOSSES, RANKS, ZONES, type Monster } from "../data/world";
import { combatStats } from "../game";
import { useAiImage } from "../ai/images";
import { Bar } from "./ui";

interface Floater {
  id: number;
  text: string;
  side: "player" | "monster";
  kind: "dmg" | "crit" | "heal" | "miss";
}

function Arena({ monster, onExit }: { monster: Monster; onExit: () => void }) {
  const { state, dispatch } = useGame();
  const c = state.character;
  const st = combatStats(state);
  const [b, setB] = useState<BattleState>(() =>
    startBattle({ hp: st.maxHp, maxHp: st.maxHp, mana: st.mana, maxMana: st.mana, atk: st.atk, mag: st.mag, def: st.def, crit: st.crit }, monster, c.inventory.potion ?? 0),
  );
  const [pose, setPose] = useState<"" | "attack" | "cast" | "hurt">("");
  const heroImg = useAiImage(c.ai?.image);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState<"" | "player" | "monster">("");
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const fid = useRef(0);
  const reported = useRef(false);

  const float = (text: string, side: Floater["side"], kind: Floater["kind"]) => {
    const id = ++fid.current;
    setFloaters((f) => [...f, { id, text, side, kind }]);
    setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 1100);
  };

  const finish = (s: BattleState) => {
    if (reported.current || !s.over) return;
    reported.current = true;
    dispatch({ type: "battleEnd", monsterId: monster.id, won: s.over === "won", fled: s.over === "fled", potionsUsed: s.potionsUsed });
  };

  const act = (move: Move) => {
    if (busy || !canUse(b, move)) return;
    const r = takeTurn(b, move);
    setBusy(true);
    if (move === "attack" || move === "power") setPose("attack");
    if (move === "bolt") setPose("cast");
    setTimeout(() => {
      if (r.missed) float("miss", "monster", "miss");
      if (r.playerHit !== null) {
        float(`−${r.playerHit}`, "monster", r.playerCrit ? "crit" : "dmg");
        setShake("monster");
      }
      if (move === "potion") float("+20", "player", "heal");
      setB({ ...r.state, monsterHp: r.state.monsterHp, player: { ...r.state.player, hp: b.player.hp } });
    }, 320);
    setTimeout(() => {
      setShake("");
      if (r.monsterHit !== null) {
        float(`−${r.monsterHit}`, "player", "dmg");
        setShake("player");
      }
      setB(r.state);
      setPose(r.state.over === "lost" ? "hurt" : "");
      finish(r.state);
    }, 820);
    setTimeout(() => {
      setShake("");
      setBusy(false);
    }, 1150);
  };

  return (
    <div className="arena-wrap">
      <div className="arena" style={{ background: `radial-gradient(ellipse at 50% 120%, ${ZONES.find((z) => z.monsters.includes(monster))?.tint ?? "#2f5a40"}, #15161a 70%)` }}>
        <div className={`fighter player ${shake === "player" ? "shake" : ""}`}>
          <div className="fighter-bars">
            <Bar icon="❤️" label={c.name} value={b.player.hp} max={b.player.maxHp} color="var(--hp)" />
            <Bar icon="🔷" label="Mana" value={b.player.mana} max={b.player.maxMana} color="var(--blue)" />
          </div>
          <div className={`battle-hero ${pose}`}>
            {heroImg ? <img src={heroImg} alt={c.name} draggable={false} /> : <span className="monster-emoji">👤</span>}
          </div>
          {floaters.filter((f) => f.side === "player").map((f) => (
            <span key={f.id} className={`floater ${f.kind}`}>{f.text}</span>
          ))}
        </div>
        <div className="vs">VS</div>
        <div className={`fighter monster ${shake === "monster" ? "shake hit" : ""} ${b.over === "won" ? "defeated" : ""}`}>
          <div className="fighter-bars">
            <Bar icon={monster.emoji} label={`${monster.name} · Lv ${monster.level}`} value={b.monsterHp} max={monster.hp} color="var(--hp)" />
          </div>
          <div className="monster-emoji">{monster.emoji}</div>
          {floaters.filter((f) => f.side === "monster").map((f) => (
            <span key={f.id} className={`floater ${f.kind}`}>{f.text}</span>
          ))}
        </div>
      </div>

      <div className="battle-ui">
        <div className="moves">
          {(Object.keys(MOVES) as Move[]).map((m) => (
            <button key={m} className="move" disabled={busy || !canUse(b, m)} onClick={() => act(m)} title={MOVES[m].desc}>
              <span>{MOVES[m].icon}</span>
              <b>{MOVES[m].label}</b>
              <small>
                {m === "potion" ? `${b.potions} left` : MOVES[m].mana ? `${MOVES[m].mana} mana` : MOVES[m].desc.split(".")[0]}
              </small>
            </button>
          ))}
        </div>
        <div className="battle-log">
          {[...b.log].reverse().slice(0, 7).map((l, i) => (
            <div key={b.log.length - i} className={i === 0 ? "latest" : ""}>
              {l}
            </div>
          ))}
        </div>
      </div>
      {b.over && !busy && (
        <div className={`battle-result ${b.over}`}>
          <h2>{b.over === "won" ? "Victory!" : b.over === "fled" ? "You got away" : "Defeated…"}</h2>
          <p className="muted">{b.over === "lost" ? "You lost 5 HP. Rest up and come back stronger." : b.over === "won" ? "Loot has been added to your bag." : "No rewards this time."}</p>
          <button className="btn primary" onClick={onExit}>
            Back to the map
          </button>
        </div>
      )}
    </div>
  );
}

export function BattleView() {
  const { state, dispatch } = useGame();
  const c = state.character;
  const [fighting, setFighting] = useState<Monster | null>(null);
  const activeBoss = state.boss ? BOSSES.find((x) => x.id === state.boss!.bossId) : undefined;

  if (fighting) return <Arena monster={fighting} onExit={() => setFighting(null)} />;

  const fight = (m: Monster) => {
    if (c.energy <= 0) return;
    dispatch({ type: "battleStart" });
    setFighting(m);
  };

  return (
    <div className="battle-view">
      <section className="card span2">
        <div className="row gap">
          <h3 className="card-title grow" style={{ margin: 0 }}>
            🗺️ Hunting Grounds
          </h3>
          <span className="energy-pill">
            ⚡ {c.energy}/{c.maxEnergy} energy
          </span>
        </div>
        <p className="hint">
          Each battle costs 1 energy. You earn energy by finishing dailies and to-dos and with the first tap of each good habit every day.
          Your gear and attributes decide the fight. {(c.inventory.potion ?? 0) > 0 && `You carry ${c.inventory.potion} ${ITEMS.potion.name}(s).`}
        </p>
        <div className="zones">
          {ZONES.map((z) => {
            const locked = c.level < z.minLevel;
            return (
              <div key={z.id} className={`zone ${locked ? "locked" : ""}`} style={{ borderColor: z.tint }}>
                <div className="zone-head" style={{ background: `linear-gradient(90deg, ${z.tint}, transparent)` }}>
                  <b>{z.name}</b>
                  <span className="muted">{locked ? `🔒 Unlocks at level ${z.minLevel}` : `Level ${z.minLevel}+`}</span>
                </div>
                <div className="monsters">
                  {z.monsters.map((m) => (
                    <button key={m.id} className="monster-card" disabled={locked || c.energy <= 0} onClick={() => fight(m)}>
                      <span className="monster-emoji small">{m.emoji}</span>
                      <b>{m.name}</b>
                      <small className="muted">
                        Lv {m.level} · {m.hp} HP · ⚔️{m.atk} 🛡️{m.def}
                      </small>
                      <small>
                        <span className="xp-t">+{m.xp} XP</span> · <span className="gold-t">+{m.gold}g</span>
                      </small>
                      <small className="drops">{m.drops.map(([id]) => ITEMS[id].icon).join(" ")}</small>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">👹 Boss Quests</h3>
        <p className="hint">
          Bosses are beaten by doing real tasks over several days. Every daily, to-do and good habit you finish strikes the boss. But each daily you
          miss lets it hit you back.
        </p>
        {activeBoss && state.boss && (
          <div className="boss-active">
            <div className="boss-big">{activeBoss.emoji}</div>
            <b>{activeBoss.name}</b>
            <p className="muted">{activeBoss.desc}</p>
            <Bar icon="💀" label="Boss HP" value={state.boss.hp} max={activeBoss.hp} color="var(--hp)" />
            <p className="hint">
              Reward: +{activeBoss.xp} XP, +{activeBoss.gold} gold, {activeBoss.loot.map((id) => ITEMS[id].icon).join(" ")}
            </p>
            <button className="btn ghost small" onClick={async () => await ask("Abandon this boss? Its progress is lost.") && dispatch({ type: "abandonBoss" })}>
              Abandon
            </button>
          </div>
        )}
        <div className="boss-list">
          {BOSSES.map((bo) => {
            const locked = bo.minRank > c.rank;
            return (
              <div key={bo.id} className={`boss-row ${locked ? "dim" : ""}`}>
                <span className="boss-emoji">{bo.emoji}</span>
                <div className="grow">
                  <b>{bo.name}</b>
                  <div className="hint">
                    {bo.hp} HP · rage {bo.rage}/missed daily · {locked ? `🔒 Rank ${RANKS[bo.minRank].letter}` : `+${bo.xp} XP, +${bo.gold}g`}
                  </div>
                </div>
                <button className="btn small" disabled={locked || !!state.boss} onClick={() => dispatch({ type: "startBoss", bossId: bo.id })}>
                  Challenge
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
