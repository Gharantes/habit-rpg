// Generated pictures live as files in the app data folder (ai/), referenced by name.
import { useEffect, useState } from "react";
import { inApp, invoke } from "../storage";

const cache = new Map<string, string>(); // name -> data URL

const CHANGED = "pictureschanged";
/** Shows the pictures again after a sync brought or deleted some. */
export function picturesChanged() {
  cache.clear();
  window.dispatchEvent(new Event(CHANGED));
}
/** Calls `f` when a sync changed the pictures; returns how to stop. */
export function onPicturesChanged(f: () => void) {
  window.addEventListener(CHANGED, f);
  return () => window.removeEventListener(CHANGED, f);
}

export async function saveAiImage(name: string, base64: string): Promise<void> {
  if (inApp) await invoke("save_image", { name, data: base64 });
  cache.set(name, `data:image/png;base64,${base64}`); // browser dev mode: memory only
}

export async function loadAiImage(name: string): Promise<string | null> {
  const hit = cache.get(name);
  if (hit) return hit;
  if (!inApp) return null;
  const b64 = await invoke<string | null>("load_image", { name });
  if (!b64) return null;
  const url = `data:image/png;base64,${b64}`;
  cache.set(name, url);
  return url;
}

export async function deleteAiImage(name: string): Promise<void> {
  if (inApp) await invoke("delete_image", { name });
  cache.delete(name);
}

/** Every stored image name, newest first. */
export async function listAiImages(): Promise<string[]> {
  if (!inApp) return [...cache.keys()].reverse();
  return invoke<string[]>("list_images");
}

export function newImageName(kind: "hero" | "icon" | "upload") {
  return `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`;
}

/** data URL of a stored image, or null while loading / if missing. */
export function useAiImage(name: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (name ? (cache.get(name) ?? null) : null));
  useEffect(() => {
    let alive = true;
    if (!name) {
      setUrl(null);
      return;
    }
    setUrl(cache.get(name) ?? null);
    const load = () =>
      loadAiImage(name)
        .then((u) => alive && setUrl(u))
        .catch(() => alive && setUrl(null));
    load();
    const stop = onPicturesChanged(load);
    return () => {
      alive = false;
      stop();
    };
  }, [name]);
  return url;
}
