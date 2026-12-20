import { useState } from "react";
import { ask } from "../ask";
import { drawCompanion, isBusy, useJob } from "../ai/jobs";
import { useAiImage } from "../ai/images";
import { useGame } from "../context";
import { ITEMS, RARITY_COLOR, statLine } from "../data/items";
import { MAX_ACTIVE_COMPANIONS, companionOutfitKey } from "../game";
import type { Companion, Slot } from "../types";
import { JobBar } from "./AiHero";
import { SLOTS } from "./HeroView";
import { ItemIcon } from "./ItemIcon";
import { Modal } from "./ui";

/** Allies met on quests: picture, personality, gear, and who comes along (at most 2). */
export function CompanionsView() {
  const { state } = useGame();
  const job = useJob();
  const list = state.companions;
  const activeCount = list.filter((x) => x.active).length;
  return (
    <div className="companions-view">
      <JobBar job={job} kind="companion" />
      {list.length === 0 ? (
        <p className="empty">No companions yet. Characters you meet on quests may offer to join you.</p>
      ) : (
        <>
          <p className="hint">
            {activeCount}/{MAX_ACTIVE_COMPANIONS} travelling with you. Active companions join your next quests.
          </p>
          {list.map((comp) => (
            <CompanionCard key={comp.id} comp={comp} full={activeCount >= MAX_ACTIVE_COMPANIONS} />
          ))}
        </>
      )}
    </div>
  );
}

function CompanionCard({ comp, full }: { comp: Companion; full: boolean }) {
  const { state, dispatch } = useGame();
  const job = useJob();
  const img = useAiImage(comp.image);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [err, setErr] = useState("");
  const drawing = job?.kind === "companion" && !job.done && !job.error;
  const stale = !!comp.image && comp.outfitKey !== companionOutfitKey(comp);

  const draw = () => {
    setErr("");
    drawCompanion(state, dispatch, comp.id).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  };
  const release = async () => {
    if (await ask(`Part ways with ${comp.name}? Their gear goes back to your bag.`)) dispatch({ type: "releaseCompanion", id: comp.id });
  };

  return (
    <section className="card companion-card">
      <div className="companion-pic">
        {img ? <img src={img} className={`ai-hero ${stale ? "stale" : ""}`} alt={comp.name} /> : <div className="ai-empty">No picture yet</div>}
        <button className="btn small" disabled={drawing || isBusy()} onClick={draw}>
          🖌️ {comp.image ? "Redraw" : "Draw"}
        </button>
        {stale && <span className="hint">Picture shows older gear</span>}
        {err && <span className="hint warn">{err}</span>}
      </div>
      <div className="companion-body">
        <div className="row gap wrap">
          <h3 className="card-title grow" style={{ margin: 0 }}>
            {comp.name}
          </h3>
          <label className="row gap" title={full && !comp.active ? `${MAX_ACTIVE_COMPANIONS} already active` : undefined}>
            <input
              type="checkbox"
              checked={comp.active}
              disabled={full && !comp.active}
              onChange={(e) => dispatch({ type: "companionActive", id: comp.id, active: e.target.checked })}
            />
            Active
          </label>
          <button className="btn ghost small" onClick={release}>
            Release
          </button>
        </div>
        {full && !comp.active && <p className="hint">{MAX_ACTIVE_COMPANIONS} companions already active.</p>}
        <p>{comp.personality}</p>
        <div className="companion-slots">
          {SLOTS.map(([s, label, icon]) => {
            const id = comp.equipment[s];
            const it = id ? ITEMS[id] : undefined;
            return (
              <button
                key={s}
                className="gcell"
                style={it ? ({ "--rar": RARITY_COLOR[it.rarity] } as React.CSSProperties) : undefined}
                title={it ? `${it.name}\n${statLine(it) || "Cosmetic"}` : `${label}: empty`}
                onClick={() => setSlot(s)}
                onContextMenu={it ? (e) => (e.preventDefault(), dispatch({ type: "companionUnequip", id: comp.id, slot: s })) : undefined}
              >
                {it ? <ItemIcon id={id!} size={40} /> : <span className="gcell-ghost">{icon}</span>}
                <span className="gcell-label">{label}</span>
              </button>
            );
          })}
        </div>
        <p className="hint">Click a slot to change gear · right-click to unequip</p>
      </div>
      {slot && <GearPicker comp={comp} slot={slot} onClose={() => setSlot(null)} />}
    </section>
  );
}

/** Pick an item from the hero's bag for one of the companion's slots. */
function GearPicker({ comp, slot, onClose }: { comp: Companion; slot: Slot; onClose: () => void }) {
  const { state, dispatch } = useGame();
  const owned = Object.entries(state.character.inventory).filter(([id, n]) => n > 0 && ITEMS[id]?.slot === slot);
  const worn = comp.equipment[slot];
  return (
    <Modal title={`${comp.name}: ${SLOTS.find(([s]) => s === slot)?.[1]}`} onClose={onClose}>
      {owned.length === 0 && <p className="empty">Nothing for this slot in your bag.</p>}
      <div className="companion-picker">
        {owned.map(([id, n]) => (
          <button key={id} className="btn" onClick={() => (dispatch({ type: "companionEquip", id: comp.id, itemId: id }), onClose())}>
            <ItemIcon id={id} size={28} /> {ITEMS[id].name} {n > 1 && <span className="muted">×{n}</span>}
          </button>
        ))}
        {worn && (
          <button className="btn ghost" onClick={() => (dispatch({ type: "companionUnequip", id: comp.id, slot }), onClose())}>
            Unequip {ITEMS[worn]?.name}
          </button>
        )}
      </div>
    </Modal>
  );
}
