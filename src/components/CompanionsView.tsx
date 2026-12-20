import { useState } from "react";
import { ask } from "../ask";
import { useJob } from "../ai/jobs";
import { useAiImage } from "../ai/images";
import { useGame } from "../context";
import { ITEMS, RARITY_COLOR, statLine } from "../data/items";
import { MAX_ACTIVE_COMPANIONS, companionOutfitKey } from "../game";
import type { Companion, Slot } from "../types";
import { JobBar, RedrawModal } from "./AiHero";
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
          <div className="companion-grid">
            {list.map((comp) => (
              <CompanionCard key={comp.id} comp={comp} full={activeCount >= MAX_ACTIVE_COMPANIONS} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function CompanionCard({ comp, full }: { comp: Companion; full: boolean }) {
  const { dispatch } = useGame();
  const job = useJob();
  const img = useAiImage(comp.image);
  const [open, setOpen] = useState(false);
  const [redraw, setRedraw] = useState(false);
  const drawing = !!job && !job.done && !job.error;
  const stale = !!comp.image && comp.outfitKey !== companionOutfitKey(comp);
  const blocked = full && !comp.active;

  return (
    <section className={`card companion-card ${comp.active ? "active" : ""}`}>
      <div className="companion-open" role="button" tabIndex={0} title="Open gear" onClick={() => setOpen(true)} onKeyDown={(e) => e.key === "Enter" && setOpen(true)}>
        <div className="companion-frame">
          {img ? <img src={img} className={`ai-hero ${stale ? "stale" : ""}`} alt={comp.name} /> : <div className="ai-empty">No picture yet</div>}
          <button
            className={`brush-btn ${drawing ? "busy" : ""}`}
            title={drawing ? "Drawing…" : `Draw ${comp.name}`}
            onClick={(e) => (e.stopPropagation(), setRedraw(true))}
          >
            🖌️
          </button>
        </div>
        <h3 className="card-title companion-name">{comp.name}</h3>
        {stale && <span className="hint">Picture shows older gear</span>}
      </div>
      <button
        className={`btn small ${comp.active ? "ghost" : ""}`}
        disabled={blocked}
        title={blocked ? `${MAX_ACTIVE_COMPANIONS} companions already active` : undefined}
        onClick={() => dispatch({ type: "companionActive", id: comp.id, active: !comp.active })}
      >
        {comp.active ? "Deactivate" : "Activate"}
      </button>
      {redraw && <RedrawModal comp={comp} onClose={() => setRedraw(false)} />}
      {open && <GearDialog comp={comp} onClose={() => setOpen(false)} />}
    </section>
  );
}

/** Personality, gear slots and release, opened from the companion's card. */
function GearDialog({ comp, onClose }: { comp: Companion; onClose: () => void }) {
  const { dispatch } = useGame();
  const [slot, setSlot] = useState<Slot | null>(null);
  const release = async () => {
    if (await ask(`Part ways with ${comp.name}? Their gear goes back to your bag.`)) {
      dispatch({ type: "releaseCompanion", id: comp.id });
      onClose();
    }
  };
  return (
    <Modal
      title={comp.name}
      onClose={onClose}
      footer={
        <button className="btn ghost small" onClick={release}>
          Release
        </button>
      }
    >
      <p className="companion-personality">{comp.personality}</p>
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
      {slot && <GearPicker comp={comp} slot={slot} onClose={() => setSlot(null)} />}
    </Modal>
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
        {owned.map(([id, n]) => {
          const it = ITEMS[id];
          return (
            <button key={id} className="companion-pick" onClick={() => (dispatch({ type: "companionEquip", id: comp.id, itemId: id }), onClose())}>
              <span className="gcell" style={{ "--rar": RARITY_COLOR[it.rarity] } as React.CSSProperties}>
                <ItemIcon id={id} size={36} />
                {n > 1 && <span className="gcell-count">{n}</span>}
              </span>
              <span className="companion-pick-text">
                <b style={{ color: RARITY_COLOR[it.rarity] }}>{it.name}</b>
                <span className="muted">{statLine(it) || "Cosmetic"}</span>
              </span>
            </button>
          );
        })}
        {worn && (
          <button className="btn ghost" onClick={() => (dispatch({ type: "companionUnequip", id: comp.id, slot }), onClose())}>
            Unequip {ITEMS[worn]?.name}
          </button>
        )}
      </div>
    </Modal>
  );
}
