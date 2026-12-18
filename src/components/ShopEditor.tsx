import { ask } from "../ask";
import { useState } from "react";
import { useGame } from "../context";
import type { ShopItem } from "../types";
import { Modal } from "./ui";

const ICONS = ["🎁", "📺", "☕", "🍜", "🍰", "🎮", "🛋️", "🛍️", "🎬", "📚", "🍺", "😴", "🎧", "🏖️", "🍕", "💆"];

export function ShopEditor({ item, isNew, onClose }: { item: ShopItem; isNew: boolean; onClose: () => void }) {
  const { dispatch } = useGame();
  const [r, setR] = useState(item);
  const save = () => {
    if (!r.title.trim()) return;
    dispatch({ type: "saveShopItem", item: { ...r, title: r.title.trim() } });
    onClose();
  };
  return (
    <Modal
      title={isNew ? "New Reward" : "Edit Reward"}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <button
              className="btn danger"
              onClick={async () => {
                if (!await ask(`Delete "${r.title}"?`)) return;
                dispatch({ type: "deleteShopItem", id: r.id });
                onClose();
              }}
            >
              Delete
            </button>
          )}
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={!r.title.trim()}>
            Save
          </button>
        </>
      }
    >
      <div className="field">
        <label>Title</label>
        <input
          autoFocus
          value={r.title}
          onChange={(e) => setR({ ...r, title: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
      </div>
      <div className="field">
        <label>Notes</label>
        <textarea rows={2} value={r.notes} onChange={(e) => setR({ ...r, notes: e.target.value })} />
      </div>
      <div className="field">
        <label>Cost (gold)</label>
        <input
          type="number"
          className="num"
          min={0}
          value={r.cost}
          onChange={(e) => setR({ ...r, cost: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
        />
      </div>
      <div className="field">
        <label>Icon</label>
        <div className="icon-grid">
          {ICONS.map((i) => (
            <button key={i} className={`icon-pick ${r.icon === i ? "on" : ""}`} onClick={() => setR({ ...r, icon: i })}>
              {i}
            </button>
          ))}
          <input
            className="icon-custom"
            value={r.icon}
            maxLength={4}
            onChange={(e) => setR({ ...r, icon: e.target.value })}
            title="Or type any emoji"
          />
        </div>
      </div>
    </Modal>
  );
}
