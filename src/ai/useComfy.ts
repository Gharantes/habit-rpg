import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { comfyAlive, listCheckpoints } from "./comfy";

/** Is ComfyUI reachable, and which checkpoints does it have? Re-checks every few seconds. */
export function useComfy(url: string) {
  const [alive, setAlive] = useState<boolean | null>(null);
  const [models, setModels] = useState<string[]>([]);

  const refresh = useCallback(async () => {
    const ok = await comfyAlive(url);
    setAlive(ok);
    if (ok) setModels(await listCheckpoints(url).catch(() => []));
  }, [url]);

  useEffect(() => {
    let alive = true;
    const tick = () => alive && refresh();
    tick();
    const t = setInterval(tick, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [refresh]);

  return { alive, models, refresh };
}

// "Draw now" requests from dialogs, picked up by the AiWatcher once state has settled.
let drawRequested = 0;
const subs = new Set<() => void>();
export function requestDraw() {
  drawRequested++;
  subs.forEach((f) => f());
}
export function useDrawRequests() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => drawRequested,
  );
}

// The last item put on, so the hero panel can offer "take it off again".
export interface LastEquip {
  slot: string;
  id: string;
  at: number;
}
let lastEquip: LastEquip | null = null;
const eqSubs = new Set<() => void>();
export function setLastEquip(v: LastEquip | null) {
  lastEquip = v;
  eqSubs.forEach((f) => f());
}
export function useLastEquip() {
  return useSyncExternalStore(
    (f) => (eqSubs.add(f), () => eqSubs.delete(f)),
    () => lastEquip,
  );
}
