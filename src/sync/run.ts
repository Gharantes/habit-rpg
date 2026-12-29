// Keeps the save and the pictures in step with the sync service (electron/sync.js), when it's connected.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { picturesChanged } from "../ai/images";
import { ask } from "../ask";
import { inApp, invoke, saveRaw, serialize } from "../storage";
import type { GameState } from "../types";
import { combine, firstDoc, readDoc, takeOver, type SyncAction } from "./merge";

declare global {
  interface Window {
    /** Saves and sends what's left; called by electron/main.js as the window closes. */
    finish?: () => Promise<void>;
  }
}

/** Waits after a change before sending it, and between checks for the other computers' changes. */
const SEND_AFTER = 5_000;
const CHECK_EVERY = 5 * 60_000;

export interface SyncStatus {
  connected: boolean;
  running: boolean;
  last: number | null;
  error: string | null;
}

let status: SyncStatus = { connected: false, running: false, last: null, error: null };
const subs = new Set<() => void>();
const update = (p: Partial<SyncStatus>) => {
  status = { ...status, ...p };
  subs.forEach((f) => f());
};
export const useSyncStatus = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => status,
  );

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
let closing = false;
/** The player chose to keep this computer's game apart; asked again on Sync now. */
let declined = false;

interface Game {
  get: () => GameState;
  dispatch: (a: SyncAction) => void;
}

/** An open dialog may hold a copy of what a newer save would change under it. */
async function dialogsClosed() {
  while (!closing && document.querySelector(".modal-backdrop")) await wait(300);
}

const describe = (s: GameState) => `${s.character.name || "Hero"}, level ${s.character.level}, ${s.character.gold} gold, ${s.tasks.length} tasks`;

/** Brings the save here and on the service together. */
async function syncSave({ get, dispatch }: Game, listed: string | undefined): Promise<void> {
  for (let tries = 0; tries < 5; tries++) {
    const link = get().sync;
    if (link && link.version === listed && !link.pending.length) return;
    const got = await invoke<{ version: string; body: string } | null>("sync_load");

    if (!got) {
      if (!link) {
        if (get().newGame) return; // nothing to share before the hero exists
        // From here on, what the player does is noted down.
        dispatch({ type: "synced", sync: { id: crypto.randomUUID(), version: "" }, sent: [] });
        while (!get().sync) await wait(20);
      }
      const mine = get();
      const version = await invoke<string | null>("sync_store", { body: JSON.stringify(firstDoc(mine, Date.now())), base: null });
      if (!version) continue;
      return dispatch({ type: "synced", sync: { id: mine.sync!.id, version }, sent: mine.sync!.pending.map((e) => e.id) });
    }

    const doc = readDoc(got.body);
    if (link?.id !== doc.id) {
      if (closing) return;
      const fresh = get().newGame && !link;
      const theirs = takeOver(get(), doc);
      if (!fresh) {
        const apart = "This computer's game isn't the one on the sync service. Press Sync now to choose again.";
        if (declined) throw new Error(apart);
        await dialogsClosed();
        const ok = await ask(
          `The sync service already has another game. Use it on this computer?\n\nOn the service: ${describe(theirs)}\nHere: ${describe(get())}\n\nThe one here is kept as a backup file. Cancel changes nothing.`,
        );
        if (!ok) {
          declined = true;
          throw new Error(apart);
        }
        await invoke("sync_backup", { data: serialize(get()) });
      }
      const sent = (get().sync?.pending ?? []).map((e) => e.id);
      return dispatch({ type: "synced", sync: { id: doc.id, version: got.version }, sent, base: theirs });
    }

    const mine = get();
    const { state, doc: next } = combine(mine, doc, got.version, Date.now());
    let version = got.version;
    if (next) {
      const stored = await invoke<string | null>("sync_store", { body: JSON.stringify(next), base: got.version });
      if (!stored) continue; // another computer wrote first
      version = stored;
    }
    if (state) await dialogsClosed();
    // The next start brings it in.
    if (state && closing) return;
    dispatch({ type: "synced", sync: { id: doc.id, version }, sent: mine.sync!.pending.map((e) => e.id), base: state });
    if (state) dispatch({ type: "cron", now: Date.now() });
    return;
  }
  throw new Error("The other computers are syncing too. It will be tried again later.");
}

let current: Promise<void> | null = null;
let again = false;

async function pass(game: Game) {
  const { connected } = await invoke<{ connected: boolean }>("sync_connection");
  if (!connected) return update({ connected, running: false, error: null });
  update({ connected, running: true });
  try {
    const docs = await invoke<Record<string, string>>("sync_list");
    await syncSave(game, docs.save);
    if (!closing && (await invoke<boolean>("sync_pictures", { docs }))) picturesChanged();
    update({ running: false, error: null, last: Date.now() });
  } catch (e) {
    update({ running: false, error: e instanceof Error ? e.message : String(e) });
  }
}

/** Syncs now, or once more after the pass that's running. */
function request(game: Game): Promise<void> {
  if (current) {
    again = true;
    return current;
  }
  current = (async () => {
    do {
      again = false;
      await pass(game).catch((e) => update({ running: false, error: String(e) }));
    } while (again);
    current = null;
  })();
  return current;
}

let now: () => void = () => {};
/** For the player's button: also asks again which game to keep. */
export const syncNow = () => {
  declined = false;
  now();
};

/** Syncs `state` while the app runs, once `ready`. */
export function useSync(state: GameState, dispatch: (a: SyncAction) => void, ready: boolean) {
  const live = useRef(state);
  live.current = state;
  const [game] = useState<Game>(() => ({ get: () => live.current, dispatch }));

  useEffect(() => {
    if (!inApp || !ready) return;
    now = () => void request(game);
    now();
    const id = setInterval(now, CHECK_EVERY);
    window.addEventListener("focus", now);
    window.finish = async () => {
      const save = () => saveRaw(serialize(live.current));
      closing = true;
      await save();
      if (!status.connected || !live.current.sync?.pending.length) return;
      await request(game);
      await wait(50); // for the last dispatch to land
      await save();
    };
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", now);
      delete window.finish;
    };
  }, [ready, game]);

  // Sends a change once the player pauses.
  const pending = state.sync?.pending;
  useEffect(() => {
    if (!ready || !pending?.length) return;
    const id = setTimeout(now, SEND_AFTER);
    return () => clearTimeout(id);
  }, [ready, pending]);
}
