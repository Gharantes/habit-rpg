import { useEffect } from "react";
import { useGame } from "../context";
import { ACHIEVEMENTS } from "../data/world";

/** Shows the oldest queued popup (achievement, level-up, loot) as a "system window". */
export function PopupLayer() {
  const { state, dispatch } = useGame();
  const p = state.popups[0];
  useEffect(() => {
    if (!p) return;
    const onKey = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "Enter") && dispatch({ type: "dismissPopup" });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p, dispatch]);
  if (!p) return null;

  let icon = "✨";
  let head = "";
  let title = "";
  let lines: string[] = [];
  if (p.kind === "achievement") {
    const a = ACHIEVEMENTS.find((x) => x.id === p.id);
    icon = a?.icon ?? "🏅";
    head = "ACHIEVEMENT UNLOCKED";
    title = a?.name ?? p.id;
    lines = [a?.desc ?? "", a?.gold ? `+${a.gold} gold` : "", "New title available"].filter(Boolean);
  } else if (p.kind === "levelUp") {
    icon = "⭐";
    head = "LEVEL UP";
    title = `Level ${p.level}`;
    lines = ["Health & energy restored", "+3 stat points to spend"];
  } else {
    icon = "🎁";
    head = "REWARD";
    title = p.title;
    lines = p.lines;
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => dispatch({ type: "dismissPopup" })}>
      <div className="sys-window" onMouseDown={(e) => e.stopPropagation()}>
        <div className="sys-head">{head}</div>
        <div className="sys-icon">{icon}</div>
        <h2>{title}</h2>
        {lines.map((l, i) => (
          <div key={i} className="sys-line">
            {l}
          </div>
        ))}
        <button className="btn primary claim" autoFocus onClick={() => dispatch({ type: "dismissPopup" })}>
          OK{state.popups.length > 1 ? ` (${state.popups.length - 1} more)` : ""}
        </button>
      </div>
    </div>
  );
}
