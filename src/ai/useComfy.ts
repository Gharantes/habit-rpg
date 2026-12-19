import { useCallback, useEffect, useState } from "react";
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
