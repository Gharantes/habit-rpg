import { useEffect } from "react";
import { useGame } from "../context";
import type { Fx } from "../types";

function Toast({ f }: { f: Fx }) {
  const { dispatch } = useGame();
  useEffect(() => {
    const ms = f.kind === "bad" || f.kind === "level" ? 6000 : 2600;
    const id = setTimeout(() => dispatch({ type: "dismissFx", id: f.id }), ms);
    return () => clearTimeout(id);
  }, [f.id, f.kind, dispatch]);
  return (
    <div
      className={`toast ${f.kind}`}
      style={f.color ? { borderLeftColor: f.color, color: f.color } : undefined}
      onClick={() => dispatch({ type: "dismissFx", id: f.id })}
    >
      {f.text}
    </div>
  );
}

export function FxLayer() {
  const { state } = useGame();
  return (
    <div className="fx-layer">
      {state.fx.map((f) => (
        <Toast key={f.id} f={f} />
      ))}
    </div>
  );
}
