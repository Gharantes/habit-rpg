import { ask } from "../ask";
import { useEffect, useRef, useState } from "react";
import { canUse, MOVES, startBattle, takeTurn, type BattleState, type Move } from "../battle";
import { useGame } from "../context";
import { claudeReady } from "../ai/claude";
import { useAiImage } from "../ai/images";
import { aiSettings, drawCreation, useJob } from "../ai/jobs";
import { useComfy } from "../ai/useComfy";
import { ComfyOffline, JobBar } from "./AiHero";
import { judgeChoice, nextStep, writeNotices } from "../ai/quest";
import { ITEMS } from "../data/items";
import { MONSTERS, type Monster } from "../data/monsters";
import { RANKS } from "../data/world";
import { combatStats } from "../game";
import { QUEST_RANKS, checkChance, statLevelOf } from "../quest/rules";
import type { QuestEffect, QuestStep } from "../types";
import { Bar } from "./ui";
import { IconPicker } from "./ItemManager";
import type { ItemDef } from "../data/items";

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
      <div className="arena" style={{ background: `radial-gradient(ellipse at 50% 120%, #2f5a40, #15161a 70%)` }}>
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
          <MonsterArt m={monster} />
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
            Back to the quest
          </button>
        </div>
      )}
    </div>
  );
}

/** The monster's picture in the arena, or its emoji. */
function MonsterArt({ m }: { m: Monster }) {
  const img = useAiImage(m.img);
  return img ? <img className="monster-emoji monster-img" src={img} alt={m.name} draggable={false} /> : <div className="monster-emoji">{m.emoji}</div>;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function BattleView() {
  const { state } = useGame();
  return state.activeQuest ? <QuestScreen /> : <QuestBoard />;
}

// ------------------------------------------------------------ board

function QuestBoard() {
  const { state, dispatch } = useGame();
  const c = state.character;
  const cfg = aiSettings(state);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const post = async () => {
    setErr("");
    setBusy(true);
    try {
      dispatch({ type: "postNotices", notices: await writeNotices(cfg, state) });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="quest-page">
      <section>
        <div className="row gap wrap">
          <h3 className="card-title grow" style={{ margin: 0 }}>
            📜 Quest Board
          </h3>
          <span className="energy-pill">🧭 {c.questPoints} Quest Points</span>
          <button className="btn primary" disabled={busy || !claudeReady(cfg)} onClick={post} title={claudeReady(cfg) ? "" : "Set up Claude in Settings → AI generation"}>
            {busy ? "The guild clerk is writing…" : "✍️ Post new notices"}
          </button>
        </div>
        <p className="hint">Spend Quest Points to take a quest. You earn them from dailies, to-dos and good habits. Harder ranks cost more and pay more.</p>
        {err && <p className="hint warn">{err}</p>}
        <div className="notices">
          {state.questBoard.map((n) => {
            const cost = QUEST_RANKS[n.rank].cost;
            const rank = RANKS[n.rank];
            const short = c.questPoints < cost;
            return (
              <div key={n.id} className="notice">
                <div className="row gap">
                  <span className="rank-chip" style={{ color: rank.color, borderColor: rank.color + "66" }}>
                    {rank.letter}
                  </span>
                  <b className="grow">{n.title}</b>
                  <button className="icon-btn" title="Take it off the board" onClick={() => dispatch({ type: "discardNotice", id: n.id })}>
                    ✕
                  </button>
                </div>
                <p className="notice-text">{n.summary}</p>
                <div className="row gap">
                  <span className="hint grow">Costs 🧭 {cost}</span>
                  <button className="btn small primary" disabled={short} title={short ? `You need ${cost - c.questPoints} more Quest Points` : ""} onClick={() => dispatch({ type: "takeQuest", id: n.id })}>
                    Take quest
                  </button>
                </div>
              </div>
            );
          })}
          {!state.questBoard.length && <p className="empty">The board is empty. Ask the guild clerk to post some notices.</p>}
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------ quest

/** The last step is waiting on Claude: none yet, a choice was picked, or a fight is over. */
function needsStep(steps: QuestStep[]) {
  const last = steps[steps.length - 1];
  if (!last) return true;
  if (last.fight) return !!last.fight.result;
  return last.picked !== undefined;
}

function QuestScreen() {
  const { state, dispatch } = useGame();
  const q = state.activeQuest!;
  const cfg = aiSettings(state);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fighting, setFighting] = useState<Monster | null>(null);
  const live = useRef(state);
  live.current = state;
  const last = q.steps[q.steps.length - 1];
  const waiting = q.status === "running" && needsStep(q.steps);
  const endRef = useRef<HTMLDivElement>(null);

  const inflight = useRef(false);
  const ask_ = async () => {
    if (inflight.current) return; // effects run twice in dev; one request per step
    inflight.current = true;
    const key = `${q.notice.id}:${q.steps.length}`;
    setErr("");
    setBusy(true);
    try {
      const r = await nextStep(cfg, state);
      const now = live.current.activeQuest;
      // abandoned or moved on while Claude was writing: drop the answer
      if (now && `${now.notice.id}:${now.steps.length}` === key) dispatch({ type: "questStep", ...r });
    } catch (e) {
      setErr(errText(e));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  // ask for the next step whenever the story is waiting on Claude
  useEffect(() => {
    if (waiting && !busy && !err) ask_();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, q.steps.length]);

  // braces: newer Chromium returns a Promise from scrollIntoView, which React would take as cleanup
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [q.steps.length, busy]);

  // with the setting on, draw what the newest step created (one picture at a time)
  const comfy = useComfy(cfg.comfyUrl);
  const job = useJob();
  const auto = !!cfg.drawQuestCreations;
  const drawn = useRef(new Set<string>());
  const made = last?.made ?? [];
  useEffect(() => {
    if (!auto || !comfy.alive) return;
    (async () => {
      for (const m of made) {
        if (drawn.current.has(m.id)) continue;
        drawn.current.add(m.id);
        try {
          await drawCreation(live.current, dispatch, m.kind, m.id);
        } catch {
          // the chip keeps its emoji and its Draw button
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, comfy.alive, q.steps.length]);

  if (fighting) return <Arena monster={fighting} onExit={() => setFighting(null)} />;

  const pick = (i: number) => dispatch({ type: "questPick", index: i, roll: 1 + Math.floor(Math.random() * 100) });
  const write = async (text: string) => {
    const key = `${q.notice.id}:${q.steps.length}`;
    const custom = await judgeChoice(cfg, state, text);
    const now = live.current.activeQuest;
    if (now && `${now.notice.id}:${now.steps.length}` === key) dispatch({ type: "questPick", index: -1, roll: 1 + Math.floor(Math.random() * 100), custom });
  };
  const abandon = async () => {
    if (await ask(`Abandon "${q.notice.title}"? The Quest Points you spent are not refunded.`)) dispatch({ type: "abandonQuest" });
  };
  const pendingFight = q.status === "running" && last?.fight && !last.fight.result ? last.fight : null;
  const foe = pendingFight ? MONSTERS[pendingFight.monsterId] : undefined;
  const rank = RANKS[q.notice.rank];

  return (
    <div className="quest-page">
      <section>
        <div className="row gap wrap">
          <span className="rank-chip" style={{ color: rank.color, borderColor: rank.color + "66" }}>
            {rank.letter}
          </span>
          <h3 className="card-title grow" style={{ margin: 0 }}>
            {q.notice.title}
          </h3>
          {q.status === "running" && (
            <button className="btn ghost small" onClick={abandon}>
              Abandon quest
            </button>
          )}
        </div>
        <p className="hint">{q.notice.summary}</p>

        <div className="quest-log">
          {q.steps.map((st, i) => (
            <StepView key={i} step={st} current={i === q.steps.length - 1} onPick={pick} onWrite={write} drawButtons={!auto || comfy.alive === false} />
          ))}
          {auto && comfy.alive === false && made.length > 0 && <ComfyOffline url={cfg.comfyUrl} launcher={cfg.launcher} />}
          <JobBar job={job} kind="icon" />
          {busy && <p className="quest-wait">✒️ The story continues…</p>}
          {err && (
            <div className="row gap">
              <p className="hint warn grow">{err}</p>
              <button className="btn small" onClick={ask_}>
                Try again
              </button>
            </div>
          )}
          {pendingFight && (
            <div className="quest-fight">
              {foe ? (
                <>
                  <FoePicture id={foe.id} />
                  <button className="btn primary" onClick={() => setFighting(foe)}>
                    ⚔️ Fight {foe.name} (Lv {foe.level})
                  </button>
                </>
              ) : (
                <button className="btn" onClick={() => dispatch({ type: "battleEnd", monsterId: pendingFight.monsterId, won: false, fled: true, potionsUsed: 0 })}>
                  The monster has vanished. Continue
                </button>
              )}
            </div>
          )}
          {q.status !== "running" && (
            <div className={`quest-end ${q.status}`}>
              <h2>{q.status === "won" ? "🏆 Quest complete!" : "💔 Quest failed"}</h2>
              <button className="btn primary" disabled={!!last?.invite && !last.invite.answer} onClick={() => dispatch({ type: "closeQuest" })}>
                Back to the board
              </button>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </section>
    </div>
  );
}

function StepView({ step, current, onPick, onWrite, drawButtons }: { step: QuestStep; current: boolean; onPick: (i: number) => void; onWrite: (text: string) => Promise<void>; drawButtons: boolean }) {
  const { state } = useGame();
  const [text, setText] = useState("");
  const [judging, setJudging] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || judging) return;
    setErr("");
    setJudging(true);
    try {
      await onWrite(text.trim());
    } catch (x) {
      setErr(errText(x));
    } finally {
      setJudging(false);
    }
  };
  const running = current && state.activeQuest?.status === "running";
  const canPick = running && step.picked === undefined && !step.fight && (!step.invite || !!step.invite.answer);
  const statOf = (id: string) => {
    const a = state.attributes.find((x) => x.id === id) ?? state.skills.find((x) => x.id === id);
    return { icon: a?.icon ?? "🎲", name: a?.name ?? id };
  };
  return (
    <div className="quest-step">
      {step.narration.split(/\n+/).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {(step.effects.length > 0 || (step.made?.length ?? 0) > 0) && (
        <div className="row gap wrap">
          {step.effects.map((e, i) => {
            const t = effectChip(e);
            return t && <span key={i} className={`chip ${e.type === "hp" && e.amount < 0 ? "bad" : e.type}`}>{t}</span>;
          })}
          {/* the monster waiting to be fought is shown above the Fight button instead */}
          {step.made?.filter((m) => !(m.kind === "monster" && step.fight && !step.fight.result && step.fight.monsterId === m.id)).map((m) => <MadeChip key={m.id} kind={m.kind} id={m.id} step={step} drawButton={drawButtons} />)}
        </div>
      )}
      {step.invite && <InviteCard invite={step.invite} open={current} />}
      {step.fight?.result && <p className="hint">⚔️ Fight: {step.fight.result === "won" ? "you won" : step.fight.result === "fled" ? "you got away" : "you lost"}.</p>}
      {step.choices.length > 0 && (
        <div className="quest-choices">
          {step.choices.map((ch, i) => {
            const st = ch.check && statOf(ch.check.stat);
            const chance = ch.check && checkChance(statLevelOf(state, ch.check.stat)?.level ?? 0, ch.check.difficulty);
            const chosen = step.picked === i;
            return (
              <button key={i} className={`quest-choice ${chosen ? "on" : ""}`} disabled={!canPick} onClick={() => onPick(i)}>
                <span className="grow">{ch.text}</span>
                {st && (
                  <span className="chip" title={`${st.name} check`}>
                    {st.icon} {st.name} · {chosen && step.roll ? step.roll.chance : chance}%
                  </span>
                )}
              </button>
            );
          })}
          {canPick && (
            <form className="row gap" onSubmit={submit}>
              <input className="grow" placeholder="Or write your own action…" value={text} maxLength={300} disabled={judging} onChange={(e) => setText(e.target.value)} />
              <button className="btn small" disabled={judging || !text.trim()}>
                {judging ? "Judging…" : "Do it"}
              </button>
            </form>
          )}
          {err && <p className="hint warn">{err}</p>}
        </div>
      )}
      {step.roll && (
        <p className={`hint ${step.roll.passed ? "good" : "warn"}`}>
          🎲 {statOf(step.roll.stat).name} check: rolled {step.roll.roll} vs {step.roll.chance}%, {step.roll.passed ? "passed" : "failed"}.
        </p>
      )}
    </div>
  );
}

/** Someone offered to join: answer before the story goes on. */
function InviteCard({ invite, open }: { invite: NonNullable<QuestStep["invite"]>; open: boolean }) {
  const { dispatch } = useGame();
  return (
    <div className="quest-invite">
      <b>🤝 {invite.name} wants to join you</b>
      {invite.looks && <p className="hint">{invite.looks}</p>}
      <p>{invite.personality}</p>
      {invite.answer ? (
        <p className={`hint ${invite.answer === "accepted" ? "good" : ""}`}>
          {invite.answer === "accepted" ? "Joined: find them on the Companions page." : "You turned them down."}
        </p>
      ) : (
        open && (
          <div className="row gap">
            <button className="btn primary small" onClick={() => dispatch({ type: "answerInvite", accept: true })}>
              Accept
            </button>
            <button className="btn small" onClick={() => dispatch({ type: "answerInvite", accept: false })}>
              Decline
            </button>
          </div>
        )
      )}
    </div>
  );
}

function effectChip(e: QuestEffect): string | null {
  switch (e.type) {
    case "hp": return `${e.amount > 0 ? "+" : "−"}${Math.abs(e.amount)} HP`;
    case "gold": return `+${e.amount} gold`;
    case "xp": return `+${e.amount} XP`;
    case "giveItem": return ITEMS[e.itemId] ? `${ITEMS[e.itemId].icon} Found: ${ITEMS[e.itemId].name}${e.qty > 1 ? ` ×${e.qty}` : ""}` : null;
    default: return null; // created things are shown by MadeChip
  }
}

/** The monster about to be fought, as a square picture; the brush opens the same picture dialog as the Monster Manager. */
function FoePicture({ id }: { id: string }) {
  const { dispatch } = useGame();
  const job = useJob();
  const [picking, setPicking] = useState(false);
  const foe = MONSTERS[id];
  const pic = useAiImage(foe?.img);
  if (!foe) return null;
  const busy = !!job && !job.done && !job.error;
  // the picture dialog speaks items: map its fields onto the monster (as MonsterEditor does), saving each change straight away
  const asItem: ItemDef = { id: foe.id, name: foe.name, icon: foe.emoji, img: foe.img, desc: foe.desc ?? "", iconPrompt: foe.iconPrompt, kind: "material", rarity: "common", price: 0 };
  const patch = (p: Partial<ItemDef>) => {
    const m = MONSTERS[id];
    if (!m) return;
    dispatch({
      type: "saveMonster",
      monster: {
        ...m,
        ...(p.name !== undefined && { name: p.name }),
        ...(p.desc !== undefined && { desc: p.desc }),
        ...("icon" in p && { emoji: p.icon || m.emoji }),
        ...("img" in p && { img: p.img }),
      },
    });
  };
  return (
    <>
      <div className="foe-pic" title={foe.name}>
        {pic ? <img src={pic} alt={foe.name} /> : <span>{foe.emoji}</span>}
        <button className={`brush-btn ${busy ? "busy" : ""}`} onClick={() => setPicking(true)} title="Change or draw its picture">
          🖌️
        </button>
      </div>
      {picking && <IconPicker it={asItem} patch={patch} what="monster" onClose={() => setPicking(false)} />}
    </>
  );
}

/** Something this step created: a new item (given or a recipe) or a new monster, with its picture once drawn. */
function MadeChip({ kind, id, step, drawButton }: { kind: "item" | "monster"; id: string; step: QuestStep; drawButton: boolean }) {
  const { state, dispatch } = useGame();
  const job = useJob();
  const [err, setErr] = useState("");
  const thing = kind === "item" ? ITEMS[id] : MONSTERS[id];
  const pic = useAiImage(thing?.img);
  if (!thing) return null;
  const emoji = "icon" in thing ? thing.icon : thing.emoji;
  const given = kind === "item" && step.effects.some((e) => e.type === "createItem" && e.give && e.item.name === thing.name);
  const label = kind === "monster" ? `New monster: ${thing.name}` : given ? `Found: ${thing.name}` : `📜 Recipe: ${thing.name}`;
  const draw = () => {
    setErr("");
    drawCreation(state, dispatch, kind, id).catch((e) => setErr(errText(e)));
  };
  return (
    <span className="chip item made-chip" title={err || undefined}>
      {pic ? <img src={pic} alt="" /> : emoji} {label}
      {!thing.img && drawButton && thing.iconPrompt && (
        <button className="btn small ghost" disabled={!!job && !job.done && !job.error} onClick={draw} title={err || "Draw it with ComfyUI"}>
          🎨 Draw
        </button>
      )}
    </span>
  );
}
